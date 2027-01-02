using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface IVideoService
{
    Task<List<VideoItemDto>> SearchVideosAsync(string? query, bool isPremium);
    Task<RenderVideoResult> RenderVideoAsync(RenderVideoRequest request);
    Task<RenderVideoResult> RenderVideoTimelineAsync(RenderVideoTimelineRequest request);
}

public class VideoService : IVideoService
{
    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IAudioMixingService _audioMixingService;
    private readonly ISubtitleService _subtitleService;
    private readonly IMemoryCache _cache;
    private readonly ILogger<VideoService> _logger;
    private static bool? _cachedIsWslMode;

    private const string SubtitleStyle = "force_style='FontName=Arial,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=1,Alignment=2,MarginV=40'";

    public VideoService(
        HttpClient httpClient,
        IConfiguration configuration,
        IAudioMixingService audioMixingService,
        ISubtitleService subtitleService,
        IMemoryCache cache,
        ILogger<VideoService> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _audioMixingService = audioMixingService;
        _subtitleService = subtitleService;
        _cache = cache;
        _logger = logger;
    }

    /// <summary>
    /// Tìm kiếm video stock từ Pixabay API theo từ khóa và trạng thái Free/Premium.
    /// Có cache kết quả 15 phút để bảo vệ giới hạn Rate Limit của Pixabay.
    /// </summary>
    public async Task<List<VideoItemDto>> SearchVideosAsync(string? query, bool isPremium)
    {
        var apiKey = _configuration["Pixabay:ApiKey"]?.Trim();
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            _logger.LogError("Pixabay:ApiKey chưa được cấu hình trong appsettings.json.");
            throw new InvalidOperationException("Chưa cấu hình API Key Pixabay trong hệ thống.");
        }

        // Nếu query trống, tìm kiếm chủ đề nền phong cảnh thiên nhiên mặc định
        var keyword = string.IsNullOrWhiteSpace(query) ? "nature" : query.Trim();
        var cacheKey = $"pixabay_videos_{keyword.ToLowerInvariant()}";

        if (!_cache.TryGetValue(cacheKey, out PixabayVideoApiResponse? apiResult) || apiResult == null)
        {
            var pixabayUrl = $"https://pixabay.com/api/videos/?key={apiKey}&q={Uri.EscapeDataString(keyword)}&per_page=20";
            _logger.LogInformation("Gọi Pixabay Videos API với keyword: '{Keyword}', isPremium: {IsPremium}", keyword, isPremium);

            var response = await _httpClient.GetAsync(pixabayUrl);
            if (!response.IsSuccessStatusCode)
            {
                var errContent = await response.Content.ReadAsStringAsync();
                _logger.LogError("Pixabay API trả về mã lỗi {StatusCode}: {Error}", response.StatusCode, errContent);
                if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
                {
                    throw new HttpRequestException("Rate limit exceeded", null, System.Net.HttpStatusCode.TooManyRequests);
                }
                throw new InvalidOperationException($"Lỗi gọi API Pixabay ({response.StatusCode}): {errContent}");
            }

            var jsonOptions = new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            };

            apiResult = await response.Content.ReadFromJsonAsync<PixabayVideoApiResponse>(jsonOptions);
            if (apiResult != null && apiResult.Hits != null && apiResult.Hits.Count > 0)
            {
                // Cache 24 giờ theo yêu cầu kỹ thuật và tuân thủ điều khoản Pixabay
                _cache.Set(cacheKey, apiResult, TimeSpan.FromHours(24));
            }
        }
        else
        {
            _logger.LogInformation("Lấy danh sách video từ MemoryCache (24h) cho keyword: '{Keyword}'", keyword);
        }
        if (apiResult == null || apiResult.Hits == null || apiResult.Hits.Count == 0)
        {
            _logger.LogInformation("Không tìm thấy video nào từ Pixabay cho từ khóa: {Keyword}", keyword);
            return new List<VideoItemDto>();
        }

        var videoList = new List<VideoItemDto>();

        foreach (var hit in apiResult.Hits)
        {
            if (hit.Videos == null) continue;

            if (!isPremium)
            {
                // Free: Chỉ lấy video có kích thước nhỏ (tiny hoặc small) và thời lượng dưới 15 giây
                if (hit.Duration > 15) continue;

                var stream = hit.Videos.Small ?? hit.Videos.Tiny;
                if (stream == null || string.IsNullOrWhiteSpace(stream.Url)) continue;

                var thumb = !string.IsNullOrWhiteSpace(stream.Thumbnail)
                    ? stream.Thumbnail
                    : hit.Videos.Tiny?.Thumbnail ?? hit.Videos.Medium?.Thumbnail ?? string.Empty;

                videoList.Add(new VideoItemDto
                {
                    Id = hit.Id,
                    Url = stream.Url,
                    Thumbnail = thumb,
                    Duration = hit.Duration,
                    Width = stream.Width,
                    Height = stream.Height,
                    IsPremium = false,
                    Tags = hit.Tags
                });
            }
            else
            {
                // Premium: Lấy video chất lượng cao (medium hoặc large), không giới hạn thời lượng
                var stream = hit.Videos.Large ?? hit.Videos.Medium ?? hit.Videos.Small;
                if (stream == null || string.IsNullOrWhiteSpace(stream.Url)) continue;

                var thumb = !string.IsNullOrWhiteSpace(stream.Thumbnail)
                    ? stream.Thumbnail
                    : hit.Videos.Medium?.Thumbnail ?? hit.Videos.Tiny?.Thumbnail ?? string.Empty;

                videoList.Add(new VideoItemDto
                {
                    Id = hit.Id,
                    Url = stream.Url,
                    Thumbnail = thumb,
                    Duration = hit.Duration,
                    Width = stream.Width,
                    Height = stream.Height,
                    IsPremium = hit.Duration > 15 || stream.Width >= 1920,
                    Tags = hit.Tags
                });
            }
        }

        return videoList;
    }

    /// <summary>
    /// Ghép video stock với audio đã mix thành file MP4 hoàn chỉnh bằng FFmpeg.
    /// Video sẽ tự động loop nếu ngắn hơn audio, hoặc cắt vừa khớp nếu dài hơn.
    /// </summary>
    public async Task<RenderVideoResult> RenderVideoAsync(RenderVideoRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.VideoUrl))
        {
            throw new ArgumentException("Đường dẫn video (VideoUrl) không được để trống.", nameof(request.VideoUrl));
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_VideoRender", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        var tempVideoPath = Path.Combine(tempDir, "input_video.mp4");
        var tempAudioPath = Path.Combine(tempDir, "input_audio.mp3");
        var tempOutputPath = Path.Combine(tempDir, "output_video.mp4");

        try
        {
            // 1. Tải file video từ Pixabay URL về đĩa tạm
            _logger.LogInformation("Đang tải video stock từ URL: {VideoUrl}", request.VideoUrl);
            var videoBytes = await _httpClient.GetByteArrayAsync(request.VideoUrl);
            await File.WriteAllBytesAsync(tempVideoPath, videoBytes);

            // 2. Chuẩn bị file âm thanh
            if (!string.IsNullOrWhiteSpace(request.AudioBase64))
            {
                // Sử dụng âm thanh đã mix từ Frontend gửi lên
                var rawBase64 = request.AudioBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }
                var audioBytes = Convert.FromBase64String(rawBase64.Trim());
                await File.WriteAllBytesAsync(tempAudioPath, audioBytes);
            }
            else if (!string.IsNullOrWhiteSpace(request.VoiceOverBase64) && !string.IsNullOrWhiteSpace(request.MusicPath))
            {
                // Tự động mix voiceover + music qua AudioMixingService
                _logger.LogInformation("AudioBase64 trống, tiến hành mix trực tiếp từ VoiceOver và MusicPath...");
                var mixedAudio = await _audioMixingService.MixAudioAsync(new MixAudioRequest
                {
                    VoiceOverBase64 = request.VoiceOverBase64,
                    MusicPath = request.MusicPath,
                    MusicVolume = request.MusicVolume ?? 0.25,
                    IsPremium = false
                });
                await File.WriteAllBytesAsync(tempAudioPath, mixedAudio.AudioBytes);
            }
            else if (!string.IsNullOrWhiteSpace(request.VoiceOverBase64))
            {
                _logger.LogInformation("AudioBase64 và MusicPath trống, dùng trực tiếp VoiceOver cho video...");
                var rawBase64 = request.VoiceOverBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }
                var audioBytes = Convert.FromBase64String(rawBase64.Trim());
                await File.WriteAllBytesAsync(tempAudioPath, audioBytes);
            }
            else
            {
                throw new ArgumentException("Yêu cầu cần cung cấp AudioBase64 hoặc VoiceOverBase64 để tạo âm thanh cho video.");
            }

            // 3. Thực thi FFmpeg ghép video + audio
            // - Lấy thời lượng chính xác của audio để đồng bộ tuyệt đối
            var audioDuration = await GetMediaDurationAsync(tempAudioPath);
            var videoDuration = await GetMediaDurationAsync(tempVideoPath);
            _logger.LogInformation("Render video đơn: Video duration = {VideoDuration:F2}s, Audio duration = {AudioDuration:F2}s", videoDuration, audioDuration);

            // Tự động tạo phụ đề SRT nếu người dùng bật EnableSubtitles
            var srtFilePath = await TryGenerateSubtitlesAsync(tempDir, request.EnableSubtitles, request.VoiceOverBase64, tempAudioPath, request.SubtitleLanguage);

            var isVideoShorter = audioDuration > 0 && videoDuration > 0 && videoDuration < audioDuration;
            var loopArg = isVideoShorter ? "-stream_loop -1 " : "";
            var durationArg = audioDuration > 0 ? $"-t {audioDuration.ToString("F3", System.Globalization.CultureInfo.InvariantCulture)} " : "";

            var isWsl = CheckIsWslMode();
            var videoArg = isWsl ? ToWslPath(tempVideoPath) : tempVideoPath;
            var audioArg = isWsl ? ToWslPath(tempAudioPath) : tempAudioPath;
            var outputArg = isWsl ? ToWslPath(tempOutputPath) : tempOutputPath;

            var baseVf = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
            if (!string.IsNullOrWhiteSpace(srtFilePath))
            {
                baseVf += $",subtitles=subtitles.srt:{SubtitleStyle}";
            }

            var ffmpegArgs = $"-y {loopArg}-i \"{videoArg}\" -i \"{audioArg}\" -vf \"{baseVf}\" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k {durationArg}-shortest -movflags +faststart \"{outputArg}\"";

            _logger.LogInformation("Bắt đầu render video qua FFmpeg: {Args}", ffmpegArgs);
            await RunProcessAsync(isWsl, "ffmpeg", ffmpegArgs, tempDir);

            if (!File.Exists(tempOutputPath))
            {
                throw new FileNotFoundException("FFmpeg đã chạy xong nhưng không tìm thấy file MP4 đầu ra.");
            }

            var resultBytes = await File.ReadAllBytesAsync(tempOutputPath);
            var timestamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");

            return new RenderVideoResult
            {
                VideoBytes = resultBytes,
                ContentType = "video/mp4",
                FileName = $"VibeScript_Podcast_{timestamp}.mp4"
            };
        }
        finally
        {
            // Dọn dẹp thư mục tạm
            try
            {
                if (Directory.Exists(tempDir))
                {
                    Directory.Delete(tempDir, recursive: true);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi khi xóa thư mục tạm: {TempDir}", tempDir);
            }
        }
    }

    /// <summary>
    /// Ghép danh sách nhiều video stock theo Timeline thành video chuẩn 1920x1080 30fps
    /// rồi lồng với audio podcast bằng FFmpeg.
    /// </summary>
    public async Task<RenderVideoResult> RenderVideoTimelineAsync(RenderVideoTimelineRequest request)
    {
        var orderedClips = request.Clips?
            .Where(c => c != null && !string.IsNullOrWhiteSpace(c.Url))
            .OrderBy(c => c.StartSec)
            .ToList();
        var useClipComposition = orderedClips != null && orderedClips.Count > 0;
        var validUrls = request.VideoUrls?.Where(u => !string.IsNullOrWhiteSpace(u)).ToList() ?? new List<string>();
        if (!useClipComposition && validUrls.Count == 0)
        {
            throw new ArgumentException("Danh sách videoUrls hoặc clips không được để trống.", nameof(request.VideoUrls));
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_TimelineRender", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        var tempAudioPath = Path.Combine(tempDir, "input_audio.mp3");
        var tempConcatPath = Path.Combine(tempDir, "concat_timeline.mp4");
        var tempOutputPath = Path.Combine(tempDir, "output_timeline.mp4");

        try
        {
            // 1. Tải tất cả video trong timeline về thư mục tạm (tái sử dụng nếu trùng URL)
            var videoFiles = new List<string>();
            var downloadedByUrl = new Dictionary<string, string>(StringComparer.Ordinal);
            var urlsToDownload = useClipComposition
                ? orderedClips!.Select(c => c.Url.Trim()).ToList()
                : validUrls;

            for (int i = 0; i < urlsToDownload.Count; i++)
            {
                var url = urlsToDownload[i];
                if (!downloadedByUrl.TryGetValue(url, out var clipPath))
                {
                    clipPath = Path.Combine(tempDir, $"clip_{downloadedByUrl.Count}.mp4");
                    _logger.LogInformation("Tải video timeline clip #{Index} từ {Url}", i + 1, url);
                    var bytes = await _httpClient.GetByteArrayAsync(url);
                    await File.WriteAllBytesAsync(clipPath, bytes);
                    downloadedByUrl[url] = clipPath;
                }
                videoFiles.Add(clipPath);
            }

            // 2. Chuẩn bị file âm thanh (đã mix hoặc mix trực tiếp)
            if (!string.IsNullOrWhiteSpace(request.AudioBase64))
            {
                var rawBase64 = request.AudioBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }
                var audioBytes = Convert.FromBase64String(rawBase64.Trim());
                await File.WriteAllBytesAsync(tempAudioPath, audioBytes);
            }
            else if (!string.IsNullOrWhiteSpace(request.VoiceOverBase64) && !string.IsNullOrWhiteSpace(request.MusicPath))
            {
                _logger.LogInformation("AudioBase64 trống, tiến hành mix trực tiếp từ VoiceOver và MusicPath cho timeline...");
                var mixedAudio = await _audioMixingService.MixAudioAsync(new MixAudioRequest
                {
                    VoiceOverBase64 = request.VoiceOverBase64,
                    MusicPath = request.MusicPath,
                    MusicVolume = request.MusicVolume ?? 0.25,
                    IsPremium = false
                });
                await File.WriteAllBytesAsync(tempAudioPath, mixedAudio.AudioBytes);
            }
            else if (!string.IsNullOrWhiteSpace(request.VoiceOverBase64))
            {
                _logger.LogInformation("AudioBase64 và MusicPath trống, dùng trực tiếp VoiceOver cho timeline...");
                var rawBase64 = request.VoiceOverBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }
                var audioBytes = Convert.FromBase64String(rawBase64.Trim());
                await File.WriteAllBytesAsync(tempAudioPath, audioBytes);
            }
            else
            {
                throw new ArgumentException("Cần cung cấp AudioBase64 hoặc VoiceOverBase64 để tạo âm thanh cho timeline.");
            }

            var isWsl = CheckIsWslMode();
            var audioArg = isWsl ? ToWslPath(tempAudioPath) : tempAudioPath;
            var outputArg = isWsl ? ToWslPath(tempOutputPath) : tempOutputPath;

            // Đo chính xác thời lượng của file âm thanh (Voice / Mixed Audio)
            var audioDuration = await GetMediaDurationAsync(tempAudioPath);
            _logger.LogInformation("Thời lượng file âm thanh đầu vào timeline: {AudioDuration:F2}s", audioDuration);

            // Tự động tạo phụ đề SRT nếu người dùng bật EnableSubtitles
            var srtFilePath = await TryGenerateSubtitlesAsync(tempDir, request.EnableSubtitles, request.VoiceOverBase64, tempAudioPath, request.SubtitleLanguage);

            if (useClipComposition)
            {
                var inv = System.Globalization.CultureInfo.InvariantCulture;
                var timelineEnd = orderedClips!.Max(c => c.StartSec + c.DurationSec);
                var totalDuration = audioDuration > 0 ? Math.Max(timelineEnd, audioDuration) : timelineEnd;
                totalDuration = Math.Max(0.1, totalDuration);

                var inputArgs = new List<string>();
                var filterParts = new List<string>
                {
                    $"color=c=black:s=1920x1080:r=30:d={totalDuration.ToString("F3", inv)}[base]"
                };

                for (int i = 0; i < orderedClips!.Count; i++)
                {
                    var clip = orderedClips[i];
                    var fileArg = isWsl ? ToWslPath(videoFiles[i]) : videoFiles[i];
                    inputArgs.Add($"-i \"{fileArg}\"");

                    var trimStart = Math.Max(0, clip.TrimStartSec ?? 0);
                    var effectiveDuration = clip.TrimEndSec.HasValue
                        ? Math.Min(clip.DurationSec, Math.Max(0.01, clip.TrimEndSec.Value - trimStart))
                        : clip.DurationSec;
                    var startSec = Math.Max(0, clip.StartSec);

                    filterParts.Add(
                        $"[{i}:v]trim=start={trimStart.ToString("F3", inv)}:duration={effectiveDuration.ToString("F3", inv)},setpts=PTS-STARTPTS+{startSec.ToString("F3", inv)}/TB,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[v{i}]"
                    );
                }

                var hasSubtitles = !string.IsNullOrWhiteSpace(srtFilePath);
                var prevLabel = "base";
                for (int i = 0; i < orderedClips.Count; i++)
                {
                    var clip = orderedClips[i];
                    var trimStart = Math.Max(0, clip.TrimStartSec ?? 0);
                    var effectiveDuration = clip.TrimEndSec.HasValue
                        ? Math.Min(clip.DurationSec, Math.Max(0.01, clip.TrimEndSec.Value - trimStart))
                        : clip.DurationSec;
                    var startSec = Math.Max(0, clip.StartSec);
                    var endSec = startSec + effectiveDuration;
                    var nextLabel = (i == orderedClips.Count - 1)
                        ? (hasSubtitles ? "vcomp" : "outv")
                        : $"tmp{i}";

                    filterParts.Add(
                        $"[{prevLabel}][v{i}]overlay=0:0:enable='between(t,{startSec.ToString("F3", inv)},{endSec.ToString("F3", inv)})'[{nextLabel}]"
                    );
                    prevLabel = nextLabel;
                }

                if (hasSubtitles)
                {
                    filterParts.Add($"[vcomp]subtitles=subtitles.srt:{SubtitleStyle}[outv]");
                }

                inputArgs.Add($"-i \"{audioArg}\"");
                var audioInputIndex = orderedClips.Count;
                var filterComplex = string.Join(";", filterParts);
                var composeArgs = $"-y {string.Join(" ", inputArgs)} -filter_complex \"{filterComplex}\" -map \"[outv]\" -map {audioInputIndex}:a:0 -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k -t {totalDuration.ToString("F3", inv)} -movflags +faststart \"{outputArg}\"";
                _logger.LogInformation("Render clip-based timeline qua FFmpeg ({Count} clips, total={Total:F2}s)", orderedClips.Count, totalDuration);
                await RunProcessAsync(isWsl, "ffmpeg", composeArgs, tempDir);
            }
            else if (videoFiles.Count == 1)
            {
                // Chỉ có 1 clip trong timeline: đo thời lượng clip để quyết định có loop hay không
                var clipArg = isWsl ? ToWslPath(videoFiles[0]) : videoFiles[0];
                var videoDuration = await GetMediaDurationAsync(videoFiles[0]);
                _logger.LogInformation("Single clip timeline: Video duration = {VideoDuration:F2}s, Audio duration = {AudioDuration:F2}s", videoDuration, audioDuration);

                var isVideoShorter = audioDuration > 0 && videoDuration > 0 && videoDuration < audioDuration;
                var loopArg = isVideoShorter ? "-stream_loop -1 " : "";
                var durationArg = audioDuration > 0 ? $"-t {audioDuration.ToString("F3", System.Globalization.CultureInfo.InvariantCulture)} " : "";

                var baseVf = "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30";
                if (!string.IsNullOrWhiteSpace(srtFilePath))
                {
                    baseVf += $",subtitles=subtitles.srt:{SubtitleStyle}";
                }

                var singleFfmpegArgs = $"-y {loopArg}-i \"{clipArg}\" -i \"{audioArg}\" -vf \"{baseVf}\" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k {durationArg}-shortest -movflags +faststart \"{outputArg}\"";
                _logger.LogInformation("Render single-clip timeline qua FFmpeg: {Args}", singleFfmpegArgs);
                await RunProcessAsync(isWsl, "ffmpeg", singleFfmpegArgs, tempDir);
            }
            else
            {
                // Bước 1: Nối tất cả các clip theo đúng thứ tự, chuẩn hóa về 1920x1080 30fps
                var inputArgs = new List<string>();
                var filterParts = new List<string>();
                var concatInputs = new List<string>();

                for (int i = 0; i < videoFiles.Count; i++)
                {
                    var fileArg = isWsl ? ToWslPath(videoFiles[i]) : videoFiles[i];
                    inputArgs.Add($"-i \"{fileArg}\"");
                    filterParts.Add($"[{i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[v{i}]");
                    concatInputs.Add($"[v{i}]");
                }

                var filterComplex = $"{string.Join(";", filterParts)};{string.Join("", concatInputs)}concat=n={videoFiles.Count}:v=1:a=0[outv]";
                var concatArg = isWsl ? ToWslPath(tempConcatPath) : tempConcatPath;

                var concatFfmpegArgs = $"-y {string.Join(" ", inputArgs)} -filter_complex \"{filterComplex}\" -map \"[outv]\" -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p \"{concatArg}\"";
                _logger.LogInformation("Bước 1: Ghép nối {Count} clips timeline qua FFmpeg...", videoFiles.Count);
                await RunProcessAsync(isWsl, "ffmpeg", concatFfmpegArgs, tempDir);

                if (!File.Exists(tempConcatPath))
                {
                    throw new FileNotFoundException("Không tạo được file video ghép nối timeline.");
                }

                // Bước 2: Đo độ dài video timeline sau khi ghép so với audio
                var timelineDuration = await GetMediaDurationAsync(tempConcatPath);
                _logger.LogInformation("Bước 2: Thời lượng timeline = {TimelineDuration:F2}s, Audio duration = {AudioDuration:F2}s", timelineDuration, audioDuration);

                // Nếu video timeline ngắn hơn voice -> loop bằng -stream_loop -1
                // Nếu video timeline dài hơn voice -> không loop, cắt chính xác theo audio
                var isTimelineShorter = audioDuration > 0 && timelineDuration > 0 && timelineDuration < audioDuration;
                var loopArg = isTimelineShorter ? "-stream_loop -1 " : "";
                var durationArg = audioDuration > 0 ? $"-t {audioDuration.ToString("F3", System.Globalization.CultureInfo.InvariantCulture)} " : "";

                // Dùng libx264 preset ultrafast kèm theo -t và -shortest để đảm bảo video dừng chính xác khi voice kết thúc.
                // Nếu có phụ đề thì burn-in trực tiếp qua filter subtitles.
                var subtitleFilter = !string.IsNullOrWhiteSpace(srtFilePath)
                    ? $"-vf \"subtitles=subtitles.srt:{SubtitleStyle}\" "
                    : "";

                var mergeFfmpegArgs = $"-y {loopArg}-i \"{concatArg}\" -i \"{audioArg}\" {subtitleFilter}-map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k {durationArg}-shortest -movflags +faststart \"{outputArg}\"";
                _logger.LogInformation("Bước 2: Lồng ghép timeline với audio qua FFmpeg: {Args}", mergeFfmpegArgs);
                await RunProcessAsync(isWsl, "ffmpeg", mergeFfmpegArgs, tempDir);
            }

            if (!File.Exists(tempOutputPath))
            {
                throw new FileNotFoundException("FFmpeg đã chạy xong nhưng không tìm thấy file MP4 timeline đầu ra.");
            }

            var resultBytes = await File.ReadAllBytesAsync(tempOutputPath);
            var timestamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");

            return new RenderVideoResult
            {
                VideoBytes = resultBytes,
                ContentType = "video/mp4",
                FileName = $"VibeScript_Timeline_{timestamp}.mp4"
            };
        }
        finally
        {
            try
            {
                if (Directory.Exists(tempDir))
                {
                    Directory.Delete(tempDir, recursive: true);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi khi xóa thư mục tạm: {TempDir}", tempDir);
            }
        }
    }

    /// <summary>
    /// Lấy thời lượng (giây) của file media (audio hoặc video) bằng ffprobe.
    /// </summary>
    private async Task<double> GetMediaDurationAsync(string filePath)
    {
        try
        {
            var isWsl = CheckIsWslMode();
            var probePath = isWsl ? ToWslPath(filePath) : filePath;
            var args = $"-v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 \"{probePath}\"";

            var output = await RunProcessAsync(isWsl, "ffprobe", args);
            if (double.TryParse(output.Trim(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var duration) && duration > 0)
            {
                return duration;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc độ dài media bằng ffprobe: {FilePath}", filePath);
        }

        return 0.0;
    }

    /// <summary>
    /// Tạo file phụ đề SRT tự động từ Voice-Over hoặc audio bằng Whisper.net nếu EnableSubtitles == true.
    /// </summary>
    private async Task<string?> TryGenerateSubtitlesAsync(
        string tempDir,
        bool enableSubtitles,
        string? voiceOverBase64,
        string audioPath,
        string? subtitleLanguage)
    {
        if (!enableSubtitles) return null;

        try
        {
            _logger.LogInformation("EnableSubtitles = true: Đang tạo phụ đề tự động bằng Whisper.net...");
            string srtContent;

            if (!string.IsNullOrWhiteSpace(voiceOverBase64))
            {
                var rawBase64 = voiceOverBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }
                var voiceBytes = Convert.FromBase64String(rawBase64.Trim());
                srtContent = await _subtitleService.GenerateSrtFromBytesAsync(voiceBytes, subtitleLanguage);
            }
            else
            {
                srtContent = await _subtitleService.GenerateSrtFromAudioAsync(audioPath, subtitleLanguage);
            }

            if (!string.IsNullOrWhiteSpace(srtContent))
            {
                var srtPath = Path.Combine(tempDir, "subtitles.srt");
                await File.WriteAllTextAsync(srtPath, srtContent, System.Text.Encoding.UTF8);
                _logger.LogInformation("Đã tạo file phụ đề SRT thành công để burn-in vào video: {Path}", srtPath);
                return srtPath;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi tạo phụ đề tự động cho video. Tiến hành render video không kèm phụ đề.");
        }

        return null;
    }

    private async Task<string> RunProcessAsync(bool isWsl, string toolName, string toolArgs, string? workingDir = null)
    {
        var psi = new ProcessStartInfo
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        if (!string.IsNullOrWhiteSpace(workingDir) && Directory.Exists(workingDir))
        {
            psi.WorkingDirectory = workingDir;
        }

        if (isWsl)
        {
            psi.FileName = "wsl";
            var cdCmd = !string.IsNullOrWhiteSpace(workingDir) ? $"cd \"{ToWslPath(workingDir)}\" && " : "";
            var escapedCommand = $"{cdCmd}{toolName} {toolArgs}".Replace("\"", "\\\"");
            psi.Arguments = $"bash -c \"{escapedCommand}\"";
        }
        else
        {
            psi.FileName = toolName;
            psi.Arguments = toolArgs;
        }

        using var process = new Process { StartInfo = psi };
        process.Start();

        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();

        await process.WaitForExitAsync();

        var stdout = await stdoutTask;
        var stderr = await stderrTask;

        if (process.ExitCode != 0)
        {
            _logger.LogError("Tiến trình {Tool} thất bại với mã lỗi {ExitCode}. Stderr: {Stderr}",
                toolName, process.ExitCode, stderr);
            throw new InvalidOperationException($"Lỗi xử lý video qua {toolName} (ExitCode {process.ExitCode}): {stderr}");
        }

        return stdout;
    }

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
