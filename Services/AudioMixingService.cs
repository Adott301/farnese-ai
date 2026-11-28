using System.Diagnostics;
using System.Globalization;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface IAudioMixingService
{
    Task<MixedAudioResult> MixAudioAsync(MixAudioRequest request);
}

public class AudioMixingService : IAudioMixingService
{
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<AudioMixingService> _logger;
    private static bool? _cachedIsWslMode;

    public AudioMixingService(IWebHostEnvironment env, ILogger<AudioMixingService> logger)
    {
        _env = env;
        _logger = logger;
    }

    public async Task<MixedAudioResult> MixAudioAsync(MixAudioRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.VoiceOverBase64))
        {
            throw new ArgumentException("Dữ liệu âm thanh Voice-Over không được để trống.", nameof(request.VoiceOverBase64));
        }

        // 1. Thu thập danh sách các bài nhạc (tối đa 3 bài)
        var activeTracks = new List<MusicTrackDto>();
        if (request.Musics != null && request.Musics.Count > 0)
        {
            activeTracks = request.Musics.Take(3).ToList();
        }
        else if (!string.IsNullOrWhiteSpace(request.MusicPath))
        {
            activeTracks.Add(new MusicTrackDto
            {
                Title = Path.GetFileNameWithoutExtension(request.MusicPath),
                Url = request.MusicPath,
                AudioUrl = request.MusicPath,
                FileName = Path.GetFileName(request.MusicPath)
            });
        }

        if (activeTracks.Count == 0)
        {
            throw new ArgumentException("Cần cung cấp ít nhất một bài nhạc nền (Musics hoặc MusicPath).");
        }

        // 2. Kiểm tra file nhạc nền trong wwwroot
        var webRoot = _env.WebRootPath;
        if (string.IsNullOrEmpty(webRoot))
        {
            webRoot = Path.Combine(_env.ContentRootPath, "wwwroot");
        }

        var resolvedMusicPaths = new List<string>();
        foreach (var track in activeTracks)
        {
            var rawPath = !string.IsNullOrWhiteSpace(track.AudioUrl) ? track.AudioUrl : track.Url;
            if (string.IsNullOrWhiteSpace(rawPath))
            {
                rawPath = track.FileName;
            }

            if (Uri.TryCreate(rawPath, UriKind.Absolute, out var uri))
            {
                rawPath = uri.AbsolutePath;
            }

            var cleanRelMusicPath = rawPath.Trim().TrimStart('/', '\\');
            var fullMusicPath = Path.Combine(webRoot, cleanRelMusicPath);
            if (!File.Exists(fullMusicPath))
            {
                _logger.LogError("Không tìm thấy file nhạc nền tại: {MusicPath}", fullMusicPath);
                throw new FileNotFoundException($"Không tìm thấy file nhạc nền: {rawPath}");
            }
            resolvedMusicPaths.Add(fullMusicPath);
        }

        // 3. Tạo thư mục tạm thời cho request
        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_AudioMix", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        var voiceTempPath = Path.Combine(tempDir, "voiceover.mp3");
        var outputExtension = request.IsPremium ? ".wav" : ".mp3";
        var outputTempPath = Path.Combine(tempDir, $"mixed_podcast{outputExtension}");

        try
        {
            // 4. Giải mã Base64 Voice-Over ra file tạm
            var rawBase64 = request.VoiceOverBase64;
            var commaIndex = rawBase64.IndexOf(',');
            if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
            {
                rawBase64 = rawBase64.Substring(commaIndex + 1);
            }

            var voiceBytes = Convert.FromBase64String(rawBase64.Trim());
            await File.WriteAllBytesAsync(voiceTempPath, voiceBytes);

            // 5. Lấy thời lượng (duration) của Voice-Over bằng ffprobe
            var duration = await GetAudioDurationAsync(voiceTempPath);
            if (duration <= 0)
            {
                duration = 30.0; // Fallback an toàn nếu không đọc được
            }

            var baseVolume = Math.Clamp(request.MusicVolume ?? 0.25, 0.0, 1.0);
            var n = activeTracks.Count;
            string filterComplex;

            if (n == 1)
            {
                // Single-track: loop toàn bộ thời lượng Voice-Over
                var fadeInDuration = Math.Min(3.0, Math.Max(0.5, duration / 2));
                var fadeOutDuration = Math.Min(3.0, Math.Max(0.5, duration / 2));
                var fadeOutStart = Math.Max(0.0, duration - fadeOutDuration);
                var volumeStr = baseVolume.ToString("0.##", CultureInfo.InvariantCulture);

                _logger.LogInformation("Trộn đơn (1 nhạc): Độ dài {Duration}s | Âm lượng: {Volume} | Premium: {IsPremium}",
                    duration, volumeStr, request.IsPremium);

                filterComplex = $"[1:a]volume={volumeStr},afade=t=in:st=0:d={fadeInDuration.ToString("0.##", CultureInfo.InvariantCulture)},afade=t=out:st={fadeOutStart.ToString("0.##", CultureInfo.InvariantCulture)}:d={fadeOutDuration.ToString("0.##", CultureInfo.InvariantCulture)}[bg];[0:a][bg]amix=inputs=2:duration=first:normalize=0[out]";
            }
            else if (string.Equals(request.MixMode, "parallel", StringComparison.OrdinalIgnoreCase))
            {
                // Multi-track Parallel: Hòa âm tất cả bài nhạc phát song song cùng lúc với âm lượng nhỏ hơn
                var parallelVol = Math.Clamp(baseVolume / Math.Sqrt(n), 0.05, 1.0);
                var volStr = parallelVol.ToString("0.##", CultureInfo.InvariantCulture);
                var fadeInDuration = Math.Min(2.5, Math.Max(0.5, duration / 3));
                var fadeOutDuration = Math.Min(2.5, Math.Max(0.5, duration / 3));
                var fadeOutStart = Math.Max(0.0, duration - fadeOutDuration);

                var filterSb = new System.Text.StringBuilder();
                for (int i = 0; i < n; i++)
                {
                    filterSb.Append($"[{i + 1}:a]volume={volStr},afade=t=in:st=0:d={fadeInDuration.ToString("0.##", CultureInfo.InvariantCulture)},afade=t=out:st={fadeOutStart.ToString("0.##", CultureInfo.InvariantCulture)}:d={fadeOutDuration.ToString("0.##", CultureInfo.InvariantCulture)}[bg{i + 1}];");
                }

                var bgLabels = string.Join("", Enumerable.Range(1, n).Select(k => $"[bg{k}]"));
                filterSb.Append($"{bgLabels}amix=inputs={n}:duration=first:normalize=0[allbg];");
                filterSb.Append("[0:a][allbg]amix=inputs=2:duration=first:normalize=0[out]");
                filterComplex = filterSb.ToString();

                _logger.LogInformation("Trộn đa nhạc song song ({Count} bài): Voice duration: {Duration}s | Âm lượng mỗi bài: {Volume}",
                    n, duration, volStr);
            }
            else
            {
                // Multi-track Sequence: Trộn lần lượt các bài nhạc theo mốc thời gian (hoặc tự động chia đều)
                var filterSb = new System.Text.StringBuilder();

                for (int i = 0; i < n; i++)
                {
                    var track = activeTracks[i];
                    double startTime;
                    double endTime;

                    if (track.StartTime.HasValue && track.EndTime.HasValue && track.EndTime.Value > track.StartTime.Value)
                    {
                        startTime = Math.Max(0.0, track.StartTime.Value);
                        endTime = Math.Min(duration, track.EndTime.Value);
                    }
                    else
                    {
                        // Tự động chia đều theo thời lượng Voice-Over
                        startTime = (i * duration) / n;
                        endTime = ((i + 1) * duration) / n;
                    }

                    var segDuration = Math.Max(0.5, endTime - startTime);
                    var fadeIn = Math.Min(2.0, Math.Max(0.3, segDuration / 4.0));
                    var fadeOut = Math.Min(2.0, Math.Max(0.3, segDuration / 4.0));
                    var fadeOutStart = Math.Max(0.0, segDuration - fadeOut);

                    var delayMs = (long)Math.Round(startTime * 1000);
                    var trackVol = Math.Clamp(track.Volume ?? baseVolume, 0.0, 1.0);

                    var durStr = segDuration.ToString("0.##", CultureInfo.InvariantCulture);
                    var fadeInStr = fadeIn.ToString("0.##", CultureInfo.InvariantCulture);
                    var fadeOutSStr = fadeOutStart.ToString("0.##", CultureInfo.InvariantCulture);
                    var fadeOutDStr = fadeOut.ToString("0.##", CultureInfo.InvariantCulture);
                    var volStr = trackVol.ToString("0.##", CultureInfo.InvariantCulture);

                    var delayFilter = delayMs > 0 ? $",adelay={delayMs}:all=1" : string.Empty;
                    filterSb.Append($"[{i + 1}:a]atrim=0:{durStr},asetpts=PTS-STARTPTS,volume={volStr},afade=t=in:st=0:d={fadeInStr},afade=t=out:st={fadeOutSStr}:d={fadeOutDStr}{delayFilter}[bg{i + 1}];");

                    _logger.LogInformation("Track #{Index} ({Title}): {Start}s -> {End}s (Duration: {SegDuration}s, Delay: {DelayMs}ms, Vol: {Vol})",
                        i + 1, track.Title, startTime.ToString("0.#"), endTime.ToString("0.#"), durStr, delayMs, volStr);
                }

                var bgLabels = string.Join("", Enumerable.Range(1, n).Select(k => $"[bg{k}]"));
                filterSb.Append($"{bgLabels}amix=inputs={n}:duration=longest:normalize=0[allbg];");
                filterSb.Append("[0:a][allbg]amix=inputs=2:duration=first:normalize=0[out]");
                filterComplex = filterSb.ToString();
            }

            // 6. Xây dựng tham số FFmpeg theo gói Premium
            var formatArgs = request.IsPremium
                ? "-c:a pcm_s16le"              // WAV 16-bit PCM chất lượng cao
                : "-c:a libmp3lame -b:a 192k";  // MP3 192kbps

            await ExecuteFfmpegMixAsync(voiceTempPath, resolvedMusicPaths, filterComplex, formatArgs, outputTempPath);

            // 7. Đọc file kết quả vào bộ nhớ
            if (!File.Exists(outputTempPath))
            {
                throw new FileNotFoundException("FFmpeg đã hoàn thành nhưng không tìm thấy file âm thanh đầu ra.");
            }

            var resultBytes = await File.ReadAllBytesAsync(outputTempPath);
            var timestamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");
            var resultFileName = request.IsPremium
                ? $"VibeScript_Podcast_{timestamp}.wav"
                : $"VibeScript_Podcast_{timestamp}.mp3";

            var contentType = request.IsPremium ? "audio/wav" : "audio/mpeg";

            return new MixedAudioResult
            {
                AudioBytes = resultBytes,
                ContentType = contentType,
                FileName = resultFileName
            };
        }
        finally
        {
            // 8. Dọn dẹp toàn bộ file tạm
            try
            {
                if (Directory.Exists(tempDir))
                {
                    Directory.Delete(tempDir, recursive: true);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi khi dọn dẹp thư mục tạm: {TempDir}", tempDir);
            }
        }
    }

    /// <summary>
    /// Lấy thời lượng (giây) của file âm thanh bằng ffprobe.
    /// </summary>
    private async Task<double> GetAudioDurationAsync(string filePath)
    {
        try
        {
            var isWsl = CheckIsWslMode();
            var probePath = isWsl ? ToWslPath(filePath) : filePath;
            var args = $"-v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 \"{probePath}\"";

            var output = await RunProcessAsync(isWsl, "ffprobe", args);
            if (double.TryParse(output.Trim(), NumberStyles.Any, CultureInfo.InvariantCulture, out var duration))
            {
                return duration;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc độ dài file bằng ffprobe: {FilePath}", filePath);
        }

        return 0.0;
    }

    /// <summary>
    /// Thực thi lệnh trộn âm thanh qua FFmpeg với danh sách nhiều file nhạc nền.
    /// </summary>
    private async Task ExecuteFfmpegMixAsync(
        string voicePath,
        List<string> musicPaths,
        string filterComplex,
        string formatArgs,
        string outputPath)
    {
        var isWsl = CheckIsWslMode();
        var voiceArg = isWsl ? ToWslPath(voicePath) : voicePath;
        var outputArg = isWsl ? ToWslPath(outputPath) : outputPath;

        var inputArgs = new System.Text.StringBuilder();
        inputArgs.Append($"-y -i \"{voiceArg}\" ");
        foreach (var musicPath in musicPaths)
        {
            var musicArg = isWsl ? ToWslPath(musicPath) : musicPath;
            inputArgs.Append($"-stream_loop -1 -i \"{musicArg}\" ");
        }

        var ffmpegArgs = $"{inputArgs}-filter_complex \"{filterComplex}\" -map \"[out]\" {formatArgs} -shortest \"{outputArg}\"";

        await RunProcessAsync(isWsl, "ffmpeg", ffmpegArgs);
    }

    /// <summary>
    /// Overload tương thích cho một file nhạc nền duy nhất.
    /// </summary>
    private Task ExecuteFfmpegMixAsync(
        string voicePath,
        string musicPath,
        string filterComplex,
        string formatArgs,
        string outputPath)
    {
        return ExecuteFfmpegMixAsync(voicePath, new List<string> { musicPath }, filterComplex, formatArgs, outputPath);
    }

    /// <summary>
    /// Chạy tool (ffmpeg/ffprobe) trực tiếp hoặc qua WSL bash.
    /// </summary>
    private async Task<string> RunProcessAsync(bool isWsl, string toolName, string toolArgs)
    {
        var psi = new ProcessStartInfo
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        if (isWsl)
        {
            psi.FileName = "wsl";
            var escapedCommand = $"{toolName} {toolArgs}".Replace("\"", "\\\"");
            psi.Arguments = $"bash -c \"{escapedCommand}\"";
        }
        else
        {
            psi.FileName = toolName;
            psi.Arguments = toolArgs;
        }

        _logger.LogInformation("Thực thi tiến trình: {FileName} {Arguments}", psi.FileName, psi.Arguments);

        using var process = new Process { StartInfo = psi };
        process.Start();

        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();

        await process.WaitForExitAsync();

        var stdout = await stdoutTask;
        var stderr = await stderrTask;

        if (process.ExitCode != 0)
        {
            _logger.LogError("Lệnh {Tool} thất bại với mã lỗi {ExitCode}. Stderr: {Stderr}",
                toolName, process.ExitCode, stderr);
            throw new InvalidOperationException($"Lỗi xử lý âm thanh qua {toolName} (ExitCode {process.ExitCode}): {stderr}");
        }

        return stdout;
    }

    /// <summary>
    /// Kiểm tra môi trường xem cần gọi qua WSL hay trực tiếp trên Windows.
    /// </summary>
    private bool CheckIsWslMode()
    {
        if (_cachedIsWslMode.HasValue) return _cachedIsWslMode.Value;

        try
        {
            using var p = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = "ffmpeg",
                    Arguments = "-version",
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };
            p.Start();
            p.WaitForExit(1500);
            _cachedIsWslMode = p.ExitCode != 0;
        }
        catch
        {
            _cachedIsWslMode = true;
        }

        return _cachedIsWslMode.Value;
    }

    /// <summary>
    /// Chuyển đường dẫn Windows (C:\path...) sang đường dẫn WSL (/mnt/c/path...).
    /// </summary>
    private static string ToWslPath(string windowsPath)
    {
        var fullPath = Path.GetFullPath(windowsPath).Replace('\\', '/');
        if (fullPath.Length >= 2 && fullPath[1] == ':')
        {
            var drive = char.ToLowerInvariant(fullPath[0]);
            return $"/mnt/{drive}{fullPath[2..]}";
        }
        return fullPath;
    }
}
