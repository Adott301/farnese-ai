using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Whisper.net;
using Whisper.net.Ggml;

namespace VibeScript.Api.Services;

public sealed record AudioTranscriptionResult(
    string PlainText,
    double AudioDurationSeconds,
    double VadSpeechSeconds,
    double VadCoverage,
    bool VadAvailable,
    int TotalEmittedSegments,
    int OutsideVadSegments,
    int LowConfidenceSegments);

public interface ISubtitleService
{
    /// <summary>
    /// Nhận diện giọng nói từ file âm thanh và trả về nội dung phụ đề định dạng .srt
    /// </summary>
    Task<string> GenerateSrtFromAudioAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default);

    /// <summary>
    /// Nhận diện giọng nói từ mảng byte âm thanh và trả về nội dung phụ đề định dạng .srt
    /// </summary>
    Task<string> GenerateSrtFromBytesAsync(byte[] audioBytes, string? language = "auto", CancellationToken cancellationToken = default);

    /// <summary>
    /// Đảm bảo model GGML đã được tải về thư mục wwwroot/models/.
    /// </summary>
    Task<string> EnsureModelDownloadedAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Nhận diện giọng nói và chuyển đổi trực tiếp thành văn bản thuần (Lyrics / Transcript)
    /// </summary>
    Task<string> TranscribeAudioToTextAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default);

    /// <summary>
    /// Nhận diện giọng nói và trả về văn bản thuần kèm chỉ số VAD coverage / thời lượng audio.
    /// </summary>
    Task<AudioTranscriptionResult> TranscribeAudioDetailedAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default);
}

public class SubtitleService : ISubtitleService
{
    private const string UncertainMarker = "[?]";
    private const string SileroVadFileName = "ggml-silero-v5.1.2.bin";

    private readonly IWebHostEnvironment _environment;
    private readonly IConfiguration _configuration;
    private readonly HttpClient _httpClient;
    private readonly ILogger<SubtitleService> _logger;

    private static readonly SemaphoreSlim _downloadLock = new(1, 1);
    private static readonly SemaphoreSlim _vadDownloadLock = new(1, 1);
    private static bool? _cachedIsWslMode;

    public SubtitleService(
        IWebHostEnvironment environment,
        IConfiguration configuration,
        HttpClient httpClient,
        ILogger<SubtitleService> logger)
    {
        _environment = environment;
        _configuration = configuration;
        _httpClient = httpClient;
        _logger = logger;
    }

    /// <summary>
    /// Đảm bảo model Whisper GGML tồn tại tại wwwroot/models/ggml-base.bin.
    /// Nếu chưa có, tự động tải từ HuggingFace.
    /// </summary>
    public async Task<string> EnsureModelDownloadedAsync(CancellationToken cancellationToken = default)
    {
        var modelFileName = _configuration["Whisper:ModelFileName"]?.Trim();
        if (string.IsNullOrWhiteSpace(modelFileName))
        {
            modelFileName = "ggml-small.bin";
        }

        var webRoot = _environment.WebRootPath;
        if (string.IsNullOrWhiteSpace(webRoot))
        {
            webRoot = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
        }

        var modelsDir = Path.Combine(webRoot, "models");
        Directory.CreateDirectory(modelsDir);

        var modelFilePath = Path.Combine(modelsDir, modelFileName);
        var baseFallbackPath = Path.Combine(modelsDir, "ggml-base.bin");

        // Kiểm tra nếu model đã tồn tại và kích thước hợp lệ (> 10MB)
        if (File.Exists(modelFilePath))
        {
            var fileInfo = new FileInfo(modelFilePath);
            if (fileInfo.Length > 10 * 1024 * 1024)
            {
                return modelFilePath;
            }
        }

        await _downloadLock.WaitAsync(cancellationToken);
        try
        {
            // Kiểm tra lại sau khi acquire lock
            if (File.Exists(modelFilePath))
            {
                var fileInfo = new FileInfo(modelFilePath);
                if (fileInfo.Length > 10 * 1024 * 1024)
                {
                    return modelFilePath;
                }
            }

            var downloadUrl = _configuration["Whisper:ModelUrl"]?.Trim();
            if (string.IsNullOrWhiteSpace(downloadUrl))
            {
                downloadUrl = modelFileName.Contains("small", StringComparison.OrdinalIgnoreCase)
                    ? "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin"
                    : "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin";
            }

            _logger.LogInformation("Bắt đầu tự động tải model Whisper ({ModelName}) từ {Url}...", modelFileName, downloadUrl);

            var tempFilePath = modelFilePath + ".tmp";
            if (File.Exists(tempFilePath))
            {
                try { File.Delete(tempFilePath); } catch { /* ignore */ }
            }

            using var response = await _httpClient.GetAsync(downloadUrl, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            response.EnsureSuccessStatusCode();

            var totalBytes = response.Content.Headers.ContentLength ?? -1L;
            await using (var contentStream = await response.Content.ReadAsStreamAsync(cancellationToken))
            await using (var fileStream = new FileStream(tempFilePath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true))
            {
                var buffer = new byte[81920];
                long totalRead = 0;
                int read;
                int lastReportedPercent = -1;

                while ((read = await contentStream.ReadAsync(buffer, 0, buffer.Length, cancellationToken)) > 0)
                {
                    await fileStream.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                    totalRead += read;

                    if (totalBytes > 0)
                    {
                        var percent = (int)((totalRead * 100) / totalBytes);
                        if (percent % 20 == 0 && percent != lastReportedPercent)
                        {
                            lastReportedPercent = percent;
                            _logger.LogInformation("Tải model Whisper: {Percent}% ({ReadMb:F1}/{TotalMb:F1} MB)", 
                                percent, totalRead / (1024.0 * 1024.0), totalBytes / (1024.0 * 1024.0));
                        }
                    }
                }
            }

            if (File.Exists(modelFilePath))
            {
                File.Delete(modelFilePath);
            }

            File.Move(tempFilePath, modelFilePath);
            _logger.LogInformation("Đã tải xong model Whisper và lưu tại: {Path}", modelFilePath);

            return modelFilePath;
        }
        catch (Exception ex)
        {
            // Nếu tải thất bại (ví dụ môi trường không có mạng tải file lớn), kiểm tra xem có model base có sẵn để fallback không
            if (File.Exists(baseFallbackPath) && new FileInfo(baseFallbackPath).Length > 10 * 1024 * 1024)
            {
                _logger.LogWarning(ex, "Không thể tải {ModelFileName} lúc này. Tự động chuyển sang sử dụng model có sẵn: {FallbackPath}", 
                    modelFileName, baseFallbackPath);
                return baseFallbackPath;
            }

            _logger.LogError(ex, "Lỗi khi tự động tải model Whisper từ URL. Bạn có thể tải thủ công file vào thư mục wwwroot/models/.");
            throw new InvalidOperationException($"Không thể tải model Whisper tự động: {ex.Message}. Vui lòng tải file '{modelFileName}' và đặt vào thư mục '{modelsDir}'.", ex);
        }
        finally
        {
            _downloadLock.Release();
        }
    }

    /// <summary>
    /// Nhận diện giọng nói từ mảng byte audio và trả về file phụ đề SRT
    /// </summary>
    public async Task<string> GenerateSrtFromBytesAsync(byte[] audioBytes, string? language = "auto", CancellationToken cancellationToken = default)
    {
        if (audioBytes == null || audioBytes.Length == 0)
        {
            throw new ArgumentException("Dữ liệu âm thanh rỗng.", nameof(audioBytes));
        }

        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_Subtitle", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        var inputAudioPath = Path.Combine(tempDir, "input_audio.bin");

        try
        {
            await File.WriteAllBytesAsync(inputAudioPath, audioBytes, cancellationToken);
            return await GenerateSrtFromAudioAsync(inputAudioPath, language, cancellationToken);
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
    /// Nhận diện giọng nói từ file âm thanh và trả về nội dung SRT
    /// </summary>
    public async Task<string> GenerateSrtFromAudioAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default)
    {
        var detailed = await GenerateSrtDetailedAsync(audioFilePath, language, cancellationToken);
        return detailed.SrtContent;
    }

    private sealed record SrtGenerationInternalResult(
        string SrtContent,
        double AudioDurationSeconds,
        double VadSpeechSeconds,
        double VadCoverage,
        bool VadAvailable,
        int TotalEmittedSegments,
        int OutsideVadSegments,
        int LowConfidenceSegments);

    private async Task<SrtGenerationInternalResult> GenerateSrtDetailedAsync(
        string audioFilePath,
        string? language = "auto",
        CancellationToken cancellationToken = default)
    {
        if (!File.Exists(audioFilePath))
        {
            throw new FileNotFoundException("Không tìm thấy file âm thanh nguồn.", audioFilePath);
        }

        // 1. Đảm bảo model GGML đã sẵn sàng
        var modelPath = await EnsureModelDownloadedAsync(cancellationToken);

        // 2. Chuẩn hóa file âm thanh sang định dạng 16kHz 16-bit Mono WAV (Yêu cầu bắt buộc của Whisper.cpp)
        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_SubtitleConvert", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        var pcmWavPath = Path.Combine(tempDir, "audio_16k_mono.wav");

        try
        {
            await ConvertToPcm16kWavAsync(audioFilePath, pcmWavPath);
            var audioDurationSeconds = GetPcmWavDurationSeconds(pcmWavPath);

            // (a) Chạy Silero VAD để đo tỷ lệ vùng tiếng nói (vad_coverage); KHÔNG loại cứng segment ngoài VAD để giữ giọng hát có nhạc nền
            var (vadAvailable, speechRegions) = await DetectSpeechRegionsWithVadAsync(pcmWavPath, cancellationToken);
            var totalSpeechSeconds = ComputeMergedSpeechSeconds(speechRegions);
            var vadCoverage = audioDurationSeconds > 0
                ? Math.Clamp(totalSpeechSeconds / audioDurationSeconds, 0.0, 1.0)
                : 0.0;

            _logger.LogInformation(
                "Silero VAD summary | vadAvailable={VadAvailable} | regions={Count} | speechSec={SpeechSec:F1}s | audioSec={AudioSec:F1}s | vad_coverage={VadCoverage:P1}",
                vadAvailable, speechRegions.Count, totalSpeechSeconds, audioDurationSeconds, vadCoverage);

            _logger.LogInformation("Khởi tạo WhisperFactory với model: {ModelPath}", modelPath);
            using var whisperFactory = WhisperFactory.FromPath(modelPath);

            var builder = whisperFactory.CreateBuilder();

            // (b) Tắt condition_on_previous_text (WithNoContext) để ngăn hiệu ứng dây chuyền ảo giác
            builder.WithNoContext();

            // Điều chỉnh ngưỡng decoder (entropy fallback ~ compression_ratio, logprob, no-speech)
            var noSpeechThreshold = 0.45f;
            if (float.TryParse(_configuration["Whisper:NoSpeechThreshold"], NumberStyles.Float, CultureInfo.InvariantCulture, out var customThreshold))
            {
                noSpeechThreshold = customThreshold;
            }
            builder.WithNoSpeechThreshold(noSpeechThreshold);
            builder.WithEntropyThreshold(2.4f);
            builder.WithLogProbThreshold(-1.0f);

            // (c) Bật xác suất decoding (Probability, MinProbability, MaxProbability, NoSpeechProbability)
            builder.WithProbabilities();

            var lang = string.IsNullOrWhiteSpace(language) ? "auto" : language.Trim().ToLowerInvariant();
            if (lang == "auto")
            {
                var cfgLang = _configuration["Whisper:Language"]?.Trim().ToLowerInvariant();
                if (!string.IsNullOrWhiteSpace(cfgLang) && cfgLang != "auto")
                {
                    lang = cfgLang;
                }
            }

            if (lang != "auto")
            {
                builder.WithLanguage(lang);
            }
            else
            {
                builder.WithLanguageDetection();
            }

            // Chỉ gợi ý initial_prompt tiếng Việt khi lang == "vi" (không ép khi auto để giữ đa ngôn ngữ)
            if (lang == "vi")
            {
                builder.WithPrompt("Lời bài hát tiếng Việt, xa xăm, mênh mông, da diết, tình ca, điệp khúc, ngàn lời ca, nỗi nhớ, đậm sâu.");
            }

            using var processor = builder.Build();

            _logger.LogInformation(
                "Bắt đầu xử lý Whisper.net (Lang={Lang}, NoContext=true, VadActive={VadActive}, NoSpeechThreshold={Threshold})...",
                lang, vadAvailable, noSpeechThreshold);
            await using var waveStream = File.OpenRead(pcmWavPath);

            var srtBuilder = new StringBuilder();
            int index = 1;
            int lowConfidenceSegmentCount = 0;
            int outsideVadEmittedCount = 0;
            string? lastSegmentNormalized = null;
            int segmentRepeatCount = 0;
            var recentNormalized = new Queue<string>();

            await foreach (var segment in processor.ProcessAsync(waveStream, cancellationToken))
            {
                var text = segment.Text?.Trim();
                if (string.IsNullOrWhiteSpace(text)) continue;

                _logger.LogDebug(
                    "Whisper Segment #{Index} [{Start} --> {End}] (NoSpeechProb={NoSpeech:F2}, Prob={Prob:F2}, MinProb={MinProb:F2})",
                    index, segment.Start, segment.End, segment.NoSpeechProbability, segment.Probability, segment.MinProbability);

                bool hasLetters = text.Any(char.IsLetter);
                bool overlapsVad = !vadAvailable || OverlapsSpeechRegion(segment.Start, segment.End, speechRegions);

                // A.2: Không loại cứng chỉ vì !overlapsVad. Loại dựa trên: no_speech_prob, thiếu chữ cái, tag nhạc/watermark/outro, hoặc độ dài bất thường ngoài VAD.
                var effectiveNoSpeechLimit = (!overlapsVad) ? Math.Max(noSpeechThreshold, 0.55f) : 0.85f;
                if (segment.NoSpeechProbability > effectiveNoSpeechLimit ||
                    !hasLetters ||
                    IsSoundEffectOrArtifact(text))
                {
                    _logger.LogDebug("Bỏ qua segment im lặng/nhiễu/outro (NoSpeech={Prob:F2}, OverlapsVad={Vad}).",
                        segment.NoSpeechProbability, overlapsVad);
                    continue;
                }

                // Kiểm tra độ tin cậy thấp hoặc bất thường ở segment ngoài vùng VAD
                string cleanedText;
                if (!overlapsVad && IsAnomalousOutsideVadSegment(segment, text))
                {
                    _logger.LogDebug("Bỏ qua segment ngoài VAD có độ dài/tốc độ bất thường.");
                    continue;
                }

                if (IsLowConfidenceSegment(segment, noSpeechThreshold))
                {
                    cleanedText = UncertainMarker;
                    lowConfidenceSegmentCount++;
                }
                else
                {
                    text = StripInlineSoundTags(text);
                    if (string.IsNullOrWhiteSpace(text) || IsSoundEffectOrArtifact(text))
                    {
                        continue;
                    }

                    // Loại bỏ segment lặp liên tiếp hoặc lặp vòng A-B-A-B (hallucination loop)
                    var normalized = text.ToLowerInvariant();
                    if (normalized.Equals(lastSegmentNormalized, StringComparison.OrdinalIgnoreCase))
                    {
                        segmentRepeatCount++;
                        if (segmentRepeatCount >= 1)
                        {
                            _logger.LogDebug("Whisper Hallucination Filter: Bỏ qua segment lặp liên tiếp lần {Count}.", segmentRepeatCount + 1);
                            continue;
                        }
                    }
                    else
                    {
                        lastSegmentNormalized = normalized;
                        segmentRepeatCount = 0;
                    }

                    // Nếu segment nằm ngoài VAD mà lặp lại vòng ngắn (trong 4 segment gần nhất) -> bỏ qua tránh bịa lặp vòng A-B-A-B
                    if (!overlapsVad && recentNormalized.Contains(normalized, StringComparer.OrdinalIgnoreCase))
                    {
                        _logger.LogDebug("Whisper Hallucination Filter: Bỏ qua segment lặp vòng ngắn ngoài VAD.");
                        continue;
                    }

                    recentNormalized.Enqueue(normalized);
                    if (recentNormalized.Count > 4)
                    {
                        recentNormalized.Dequeue();
                    }

                    cleanedText = CleanInSegmentRepetitions(text);
                    if (string.IsNullOrWhiteSpace(cleanedText) || IsSoundEffectOrArtifact(cleanedText))
                    {
                        continue;
                    }

                    cleanedText = CapitalizeSentences(cleanedText);
                }

                if (!overlapsVad)
                {
                    outsideVadEmittedCount++;
                }

                srtBuilder.AppendLine(index.ToString());
                srtBuilder.AppendLine($"{FormatSrtTime(segment.Start)} --> {FormatSrtTime(segment.End)}");
                srtBuilder.AppendLine(cleanedText);
                srtBuilder.AppendLine();
                index++;
            }

            var totalEmittedSegments = index - 1;
            var lowConfRatio = totalEmittedSegments > 0
                ? lowConfidenceSegmentCount / (double)totalEmittedSegments
                : 0.0;
            var srtContent = srtBuilder.ToString().Trim();
            _logger.LogInformation(
                "Whisper segment stats | total={Total} | outsideVad={OutsideVad} | uncertainSegments={LowConf} ({Ratio:P1}) | vad_coverage={VadCoverage:P1}",
                totalEmittedSegments, outsideVadEmittedCount, lowConfidenceSegmentCount, lowConfRatio, vadCoverage);

            return new SrtGenerationInternalResult(
                srtContent,
                audioDurationSeconds,
                totalSpeechSeconds,
                vadCoverage,
                vadAvailable,
                totalEmittedSegments,
                outsideVadEmittedCount,
                lowConfidenceSegmentCount);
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
                _logger.LogWarning(ex, "Lỗi khi xóa thư mục tạm convert: {TempDir}", tempDir);
            }
        }
    }

    /// <summary>
    /// Chuyển đổi audio trực tiếp thành văn bản thuần (Lyrics / Transcript)
    /// </summary>
    public async Task<string> TranscribeAudioToTextAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default)
    {
        var detailed = await TranscribeAudioDetailedAsync(audioFilePath, language, cancellationToken);
        return detailed.PlainText;
    }

    /// <summary>
    /// Chuyển đổi audio thành văn bản thuần kèm chỉ số VAD coverage và thống kê segment.
    /// </summary>
    public async Task<AudioTranscriptionResult> TranscribeAudioDetailedAsync(string audioFilePath, string? language = "auto", CancellationToken cancellationToken = default)
    {
        var srtResult = await GenerateSrtDetailedAsync(audioFilePath, language, cancellationToken);
        _logger.LogDebug("Whisper Raw Output SRT Length: {Length}", srtResult.SrtContent.Length);
        var plainText = SrtToPlainText(srtResult.SrtContent);

        var normalizedLang = string.IsNullOrWhiteSpace(language) ? "auto" : language.Trim().ToLowerInvariant();
        if (normalizedLang == "vi" || (normalizedLang == "auto" && ContainsVietnameseDiacritics(plainText)))
        {
            plainText = VietnameseSyllableValidator.AnnotateUncertainWhisperLines(
                plainText,
                out int oovFlaggedLines,
                out var suspiciousPhrases);
            if (oovFlaggedLines > 0)
            {
                _logger.LogInformation(
                    "Whisper OOV check | flaggedLines={FlaggedLines} | suspiciousPhrases={PhraseCount}",
                    oovFlaggedLines, suspiciousPhrases.Count);
            }
        }

        _logger.LogInformation(
            "Whisper Filtered PlainText Lyrics Length: {Length} | vad_coverage={VadCoverage:P1}",
            plainText.Length, srtResult.VadCoverage);

        return new AudioTranscriptionResult(
            plainText,
            srtResult.AudioDurationSeconds,
            srtResult.VadSpeechSeconds,
            srtResult.VadCoverage,
            srtResult.VadAvailable,
            srtResult.TotalEmittedSegments,
            srtResult.OutsideVadSegments,
            srtResult.LowConfidenceSegments);
    }

    private static bool ContainsVietnameseDiacritics(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return false;
        foreach (var ch in text)
        {
            if (ch == 'đ' || ch == 'Đ' || ch > 127)
            {
                // Kiểm tra nhanh các ký tự có dấu tiếng Việt phổ biến
                if (ch is (>= '\u00C0' and <= '\u01B0') or (>= '\u1EA0' and <= '\u1EF9'))
                {
                    return true;
                }
            }
        }
        return false;
    }

    private static double GetPcmWavDurationSeconds(string pcmWavPath)
    {
        var fileInfo = new FileInfo(pcmWavPath);
        if (!fileInfo.Exists || fileInfo.Length <= 44)
        {
            return 0.0;
        }
        // 16kHz * 1 channel * 16-bit (2 bytes) = 32,000 bytes/sec
        return (fileInfo.Length - 44) / 32000.0;
    }

    private static double ComputeMergedSpeechSeconds(List<(TimeSpan Start, TimeSpan End)> regions)
    {
        if (regions.Count == 0) return 0.0;

        var ordered = regions
            .Where(r => r.End > r.Start)
            .OrderBy(r => r.Start)
            .ToList();
        if (ordered.Count == 0) return 0.0;

        double total = 0.0;
        var curStart = ordered[0].Start;
        var curEnd = ordered[0].End;
        for (int i = 1; i < ordered.Count; i++)
        {
            if (ordered[i].Start <= curEnd)
            {
                if (ordered[i].End > curEnd) curEnd = ordered[i].End;
            }
            else
            {
                total += (curEnd - curStart).TotalSeconds;
                curStart = ordered[i].Start;
                curEnd = ordered[i].End;
            }
        }
        total += (curEnd - curStart).TotalSeconds;
        return total;
    }

    private static bool IsAnomalousOutsideVadSegment(SegmentData segment, string text)
    {
        var durationSeconds = Math.Max(0.0, (segment.End - segment.Start).TotalSeconds);
        var words = Regex.Matches(text, @"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*").Count;
        if (words == 0) return true;

        // Đoạn rất dài (> 18s) nhưng chỉ bịa <= 4 từ rời rạc trên nền nhạc không lời
        if (durationSeconds > 18.0 && words <= 4)
        {
            return true;
        }

        // Bịa nén tốc độ bất thường (> 8 từ/giây hoặc >= 4 từ trong < 0.4s)
        if ((words >= 4 && durationSeconds < 0.40) ||
            (durationSeconds >= 0.25 && (words / durationSeconds) > 8.0))
        {
            return true;
        }

        // Từ cảm thán đơn lẻ độ tin cậy trung bình thấp ngoài VAD (vd "Ready", "Woo~", "Ừm.")
        if (words <= 2 && durationSeconds < 1.8 && segment.Probability < 0.65f)
        {
            return true;
        }

        return false;
    }

    private static bool IsLowConfidenceSegment(SegmentData segment, float noSpeechThreshold)
    {
        if (segment.NoSpeechProbability > noSpeechThreshold)
        {
            return true;
        }

        if (segment.Probability > 0f && segment.Probability < 0.35f)
        {
            return true;
        }

        if (segment.MinProbability > 0f && segment.MinProbability < 0.08f && segment.Probability < 0.45f)
        {
            return true;
        }

        return false;
    }

    private static bool OverlapsSpeechRegion(TimeSpan start, TimeSpan end, List<(TimeSpan Start, TimeSpan End)> speechRegions)
    {
        var pad = TimeSpan.FromMilliseconds(250);
        foreach (var region in speechRegions)
        {
            if (end >= region.Start - pad && start <= region.End + pad)
            {
                return true;
            }
        }
        return false;
    }

    private async Task<(bool VadAvailable, List<(TimeSpan Start, TimeSpan End)> Regions)> DetectSpeechRegionsWithVadAsync(
        string pcmWavPath,
        CancellationToken cancellationToken)
    {
        try
        {
            var vadModelPath = await EnsureVadModelDownloadedAsync(cancellationToken);
            if (string.IsNullOrWhiteSpace(vadModelPath) || !File.Exists(vadModelPath))
            {
                return (false, new List<(TimeSpan, TimeSpan)>());
            }

            using var vadFactory = WhisperVadFactory.FromPath(vadModelPath);
            using var vadProcessor = vadFactory.CreateBuilder()
                .WithThreshold(0.55f)
                .WithMinSpeechDuration(TimeSpan.FromMilliseconds(350))
                .WithMinSilenceDuration(TimeSpan.FromMilliseconds(300))
                .Build();

            var regions = new List<(TimeSpan Start, TimeSpan End)>();
            await using var stream = File.OpenRead(pcmWavPath);
            var detectedSegments = await vadProcessor.DetectSpeechAsync(stream, cancellationToken);
            foreach (var speech in detectedSegments)
            {
                regions.Add((speech.Start, speech.End));
            }

            _logger.LogInformation("Silero VAD phát hiện {Count} vùng tiếng nói.", regions.Count);
            return (true, regions);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể chạy Silero VAD, fallback sang bộ lọc NoSpeechProbability.");
            return (false, new List<(TimeSpan, TimeSpan)>());
        }
    }

    private async Task<string?> EnsureVadModelDownloadedAsync(CancellationToken cancellationToken)
    {
        // 3.a: Ưu tiên đọc model đã đóng gói cùng bản build/deploy (AppContext.BaseDirectory/wwwroot/models/)
        var bundledPath = Path.Combine(AppContext.BaseDirectory, "wwwroot", "models", SileroVadFileName);
        if (File.Exists(bundledPath) && new FileInfo(bundledPath).Length > 100 * 1024)
        {
            return bundledPath;
        }

        var webRoot = _environment.WebRootPath;
        if (string.IsNullOrWhiteSpace(webRoot))
        {
            webRoot = Path.Combine(_environment.ContentRootPath ?? Directory.GetCurrentDirectory(), "wwwroot");
        }

        var modelsDir = Path.Combine(webRoot, "models");
        Directory.CreateDirectory(modelsDir);
        var vadModelPath = Path.Combine(modelsDir, SileroVadFileName);

        if (File.Exists(vadModelPath) && new FileInfo(vadModelPath).Length > 100 * 1024)
        {
            return vadModelPath;
        }

        await _vadDownloadLock.WaitAsync(cancellationToken);
        try
        {
            if (File.Exists(vadModelPath) && new FileInfo(vadModelPath).Length > 100 * 1024)
            {
                return vadModelPath;
            }

            var tempPath = vadModelPath + ".tmp";
            if (File.Exists(tempPath)) File.Delete(tempPath);

            _logger.LogInformation("Đang tải model Silero VAD ({FileName})...", SileroVadFileName);
            await using (var modelStream = await WhisperGgmlDownloader.Default.GetGgmlSileroVadModelAsync(SileroVadType.V5_1_2, cancellationToken))
            await using (var fileStream = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true))
            {
                await modelStream.CopyToAsync(fileStream, cancellationToken);
            }

            if (File.Exists(vadModelPath)) File.Delete(vadModelPath);
            File.Move(tempPath, vadModelPath);
            _logger.LogInformation("Đã tải xong Silero VAD model tại {Path}", vadModelPath);
            return vadModelPath;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Tải Silero VAD model không thành công; sẽ dùng fallback NoSpeechProbability.");
            return null;
        }
        finally
        {
            _vadDownloadLock.Release();
        }
    }

    /// <summary>
    /// Chuyển đổi nội dung SRT sang văn bản thuần loại bỏ index và timestamp, áp dụng bộ lọc hậu xử lý ảo giác
    /// </summary>
    public static string SrtToPlainText(string srt)
    {
        if (string.IsNullOrWhiteSpace(srt)) return string.Empty;

        var lines = srt.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
        var sb = new StringBuilder();

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line)) continue;
            if (int.TryParse(line, out _)) continue;
            if (line.Contains("-->")) continue;

            sb.AppendLine(line);
        }

        var plainText = sb.ToString().Trim();
        return FilterHallucinations(plainText);
    }

    /// <summary>
    /// Danh sách cụm từ watermark, bản quyền phụ đề mà Whisper thường bị ảo giác khi gặp khoảng lặng
    /// </summary>
    private static readonly string[] SubtitleWatermarks = new[]
    {
        "subtitles by", "subtitled by", "phụ đề bởi", "transcribed by",
        "captioned by", "captioning by", "provided by", "amara.org",
        "opensubtitles", "translated by", "dịch bởi", "thực hiện bởi",
        "chúc các bạn nghe nhạc vui vẻ", "cảm ơn các bạn đã theo dõi",
        "cảm ơn các bạn đã xem", "cảm ơn đã xem", "cảm ơn các bạn đã đón",
        "hẹn gặp lại trong video", "video hấp dẫn", "bỏ lỡ những video",
        "đăng ký kênh", "đăng kí kênh", "theo dõi kênh", "nhấn chuông",
        "like và share", "hãy subscribe", "subscribe cho kênh", "please subscribe", "thanks for watching"
    };

    /// <summary>
    /// Danh sách từ khóa mô tả âm thanh môi trường hoặc câu cảm ơn kết video khi đứng độc lập trọn vẹn trong một dòng (Exact Match)
    /// </summary>
    private static readonly HashSet<string> ExactSoundEffectPhrases = new(StringComparer.OrdinalIgnoreCase)
    {
        "music", "[music]", "(music)", "*music*", "âm nhạc", "[âm nhạc]", "(âm nhạc)", "*âm nhạc*",
        "nhạc", "[nhạc]", "(nhạc)", "*nhạc*", "instrumental", "music playing", "instrumental music",
        "background music", "soft music", "upbeat music",
        "cảm ơn các bạn", "cảm ơn bạn", "cảm ơn", "cảm ơn quý vị", "cảm ơn đã theo dõi",
        "thank you", "thank you very much", "thanks for watching",
        "birds chirping", "bird chirping", "birds singing", "bird sound", "crickets",
        "laughter", "laughing", "giggling", "applause", "clapping", "cheering",
        "audience cheering", "audience applause", "standing ovation",
        "silence", "static", "beep", "beeping", "coughing", "throat clearing",
        "sigh", "sighing", "whispering", "chuckle", "snicker", "gasp",
        "wind blowing", "water splashing", "rain falling"
    };

    /// <summary>
    /// Kiểm tra xem một dòng/segment có chứa mô tả âm thanh môi trường hoặc watermark hay không (chỉ lọc rác rõ ràng, không xóa từ hợp lệ trong câu)
    /// </summary>
    public static bool IsSoundEffectOrArtifact(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return true;

        var trimmed = text.Trim();

        // Giữ nguyên ký hiệu đánh dấu đoạn không rõ [?]
        if (string.Equals(trimmed, UncertainMarker, StringComparison.Ordinal))
        {
            return false;
        }

        // 1. Ký hiệu nốt nhạc (kể cả ♪~, ♫~...)
        if (Regex.IsMatch(trimmed, @"^[♪♫♩♬~\s]+$"))
        {
            return true;
        }

        // 2. Toàn bộ dòng được bao bọc bởi ngoặc vuông [...], ngoặc đơn (...), hoặc dấu sao *...* (chú thích cảnh/nhạc của Whisper)
        if ((trimmed.StartsWith('[') && trimmed.EndsWith(']')) ||
            (trimmed.StartsWith('(') && trimmed.EndsWith(')')) ||
            (trimmed.Length >= 3 && trimmed.StartsWith('*') && trimmed.EndsWith('*')))
        {
            return true;
        }

        // 3. Khớp chính xác cụm từ mô tả âm thanh / câu cảm ơn kết thúc đứng trọn vẹn trong dòng
        var withoutTrailingPunct = trimmed.TrimEnd('.', '!', ',', ';', ':', ' ');
        if (ExactSoundEffectPhrases.Contains(trimmed) || ExactSoundEffectPhrases.Contains(withoutTrailingPunct))
        {
            return true;
        }

        // 4. Kiểm tra watermark phụ đề rõ ràng
        var lower = trimmed.ToLowerInvariant();
        foreach (var watermark in SubtitleWatermarks)
        {
            if (lower.Contains(watermark, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// Loại bỏ các tag mô tả âm thanh đặt trong ngoặc vuông, ngoặc đơn, dấu sao (*Nhạc*) hoặc nốt nhạc ♪ nội dòng
    /// </summary>
    public static string StripInlineSoundTags(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        // Xóa [Music], [Applause], (laughter), *Nhạc*, *Music*, và ký tự nốt nhạc ♪♫ nhưng bảo toàn ký hiệu [?]
        var stripped = Regex.Replace(text, @"\[(?!\?\])[^\]]*\]|\([^\)]*\)", string.Empty);
        stripped = Regex.Replace(stripped, @"\*(?:nhạc|âm\s*nhạc|music|instrumental|applause|tiếng[^\*]{0,30})\*", string.Empty, RegexOptions.IgnoreCase);
        stripped = Regex.Replace(stripped, @"[♪♫♩♬]+~?", string.Empty);

        // Chuẩn hóa khoảng trắng sau khi xóa tag
        return Regex.Replace(stripped, @"[ \t]+", " ").Trim();
    }

    /// <summary>
    /// Chuẩn hóa định dạng lời bài hát: viết hoa đầu câu, thêm dấu câu, chuẩn hóa khoảng trắng và viết hoa tên riêng
    /// </summary>
    public static string NormalizeLyricsText(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
        var formattedLines = new List<string>();

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line)) continue;

            // Xóa tag âm thanh nội dòng
            line = StripInlineSoundTags(line);
            if (string.IsNullOrWhiteSpace(line)) continue;

            // Kiểm tra nếu cả dòng là âm thanh môi trường
            if (IsSoundEffectOrArtifact(line)) continue;

            // Chuẩn hóa khoảng trắng thừa
            line = Regex.Replace(line, @"[ \t]+", " ").Trim();

            // Chuẩn hóa khoảng trắng quanh dấu câu: không cách trước dấu, cách 1 khoảng sau dấu
            line = Regex.Replace(line, @"\s+([,.:;?!])", "$1");
            line = Regex.Replace(line, @"([,.:;?!])(?=[\p{L}\d])", "$1 ");

            // Viết hoa tên riêng phổ biến
            line = CapitalizeProperNouns(line);

            // Viết hoa chữ cái đầu dòng và sau dấu chấm, hỏi chấm, chấm than
            line = CapitalizeSentences(line);

            // Thêm dấu câu phù hợp nếu cuối dòng chưa có dấu câu (không thêm dấu chấm sau [?])
            if (line.Length > 0 && !char.IsPunctuation(line[^1]) && !line.EndsWith(UncertainMarker, StringComparison.Ordinal))
            {
                line += ".";
            }

            formattedLines.Add(line);
        }

        return string.Join(Environment.NewLine, formattedLines);
    }

    /// <summary>
    /// Viết hoa các tên riêng địa danh, nền tảng phổ biến
    /// </summary>
    private static string CapitalizeProperNouns(string line)
    {
        var properNouns = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "việt nam", "Việt Nam" },
            { "viet nam", "Việt Nam" },
            { "sài gòn", "Sài Gòn" },
            { "sai gon", "Sài Gòn" },
            { "hà nội", "Hà Nội" },
            { "ha noi", "Hà Nội" },
            { "đà nẵng", "Đà Nẵng" },
            { "da nang", "Đà Nẵng" },
            { "youtube", "YouTube" },
            { "tiktok", "TikTok" },
            { "facebook", "Facebook" },
            { "instagram", "Instagram" },
            { "vibescript", "VibeScript" }
        };

        foreach (var (key, value) in properNouns)
        {
            line = Regex.Replace(line, $@"\b{Regex.Escape(key)}\b", value, RegexOptions.IgnoreCase);
        }

        return line;
    }

    /// <summary>
    /// Viết hoa chữ cái đầu dòng và sau dấu ngắt câu
    /// </summary>
    public static string CapitalizeSentences(string line)
    {
        if (string.IsNullOrWhiteSpace(line)) return string.Empty;

        // Viết hoa chữ cái đầu tiên trong dòng
        var chars = line.ToCharArray();
        for (int i = 0; i < chars.Length; i++)
        {
            if (char.IsLetter(chars[i]))
            {
                chars[i] = char.ToUpper(chars[i], CultureInfo.CurrentCulture);
                break;
            }
        }
        line = new string(chars);

        // Viết hoa chữ cái sau dấu chấm, chấm than, hỏi chấm kèm khoảng trắng
        line = Regex.Replace(line, @"(?<=[\.\?!]\s+)([\p{L}])", m => m.Value.ToUpper(CultureInfo.CurrentCulture));

        return line;
    }

    /// <summary>
    /// Bộ lọc hậu xử lý (Post-processing filter) loại bỏ các từ, cụm từ và dòng bị lặp lại vô nghĩa (được nới lỏng cho lời bài hát)
    /// </summary>
    public static string FilterHallucinations(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        // 1. Loại bỏ cụm từ lặp lại liên tiếp quá nhiều lần (>= 5 lần, để bảo lưu điệp khúc bài hát)
        var phraseRepeatRegex = new Regex(@"\b((?:[\w\p{L}]+[\s,;.!?]+){1,4}?)\1{4,}", RegexOptions.IgnoreCase);
        text = phraseRepeatRegex.Replace(text, match => match.Groups[1].Value.Trim());

        // 2. Rút gọn từ đơn lặp lại liên tiếp quá nhiều lần (>= 5 lần, để bảo lưu từ cảm thán trong nhạc như 'yeah yeah')
        var wordRepeatRegex = new Regex(@"\b([\w\p{L}]+)(?:[\s,;.!?]+\1){4,}\b", RegexOptions.IgnoreCase);
        text = wordRepeatRegex.Replace(text, "$1");

        // 3. Xử lý theo từng dòng: loại bỏ các dòng bị lặp lại liên tục, lặp vòng A-B-A-B, hoặc mô tả âm thanh rác
        var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
        var filteredLines = new List<string>();
        string? lastLine = null;
        int repeatCount = 0;
        var recentLines = new Queue<string>();

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line)) continue;

            // Loại bỏ hoàn toàn mô tả âm thanh môi trường hoặc watermark
            if (IsSoundEffectOrArtifact(line)) continue;

            // Xóa tag âm thanh nội dòng nếu có
            line = StripInlineSoundTags(line);
            if (string.IsNullOrWhiteSpace(line) || IsSoundEffectOrArtifact(line)) continue;

            var normalized = line.ToLowerInvariant();
            if (string.Equals(normalized, lastLine, StringComparison.OrdinalIgnoreCase))
            {
                repeatCount++;
                if (repeatCount >= 2) // Xuất hiện liên tiếp từ lần 3 -> bỏ qua (giữ tối đa 2 dòng cho điệp khúc ngân)
                {
                    continue;
                }
            }
            else
            {
                lastLine = normalized;
                repeatCount = 0;
            }

            // Phát hiện lặp vòng ngắn A-B-A-B (cùng dòng lặp lại trong cửa sổ 3 dòng liền trước >= 2 lần trước đó)
            if (recentLines.Count(r => string.Equals(r, normalized, StringComparison.OrdinalIgnoreCase)) >= 2)
            {
                continue;
            }

            recentLines.Enqueue(normalized);
            if (recentLines.Count > 4)
            {
                recentLines.Dequeue();
            }

            filteredLines.Add(line);
        }

        var result = string.Join(Environment.NewLine, filteredLines);

        // 4. Định dạng và chuẩn hóa văn bản như lời bài hát
        return NormalizeLyricsText(result);
    }

    /// <summary>
    /// Làm sạch các từ lặp lại bất thường trong phạm vi một segment
    /// </summary>
    private static string CleanInSegmentRepetitions(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        // Nếu cả segment chỉ gồm 1 từ lặp lại >= 2 lần (vd: "bunny bunny", "bunny bunny bunny") -> loại bỏ hoàn toàn
        var words = text.Split(new[] { ' ', '\t', ',', '.', '!', '?', ';', ':' }, StringSplitOptions.RemoveEmptyEntries);
        if (words.Length >= 2 && words.All(w => string.Equals(w, words[0], StringComparison.OrdinalIgnoreCase)))
        {
            return string.Empty;
        }

        // Rút gọn từ lặp lại liên tiếp >= 3 lần trong câu thành 1 từ duy nhất
        var wordRepeatRegex = new Regex(@"\b([\w\p{L}]+)(?:[\s,;.!?]+\1){2,}\b", RegexOptions.IgnoreCase);
        var cleaned = wordRepeatRegex.Replace(text, "$1");

        return cleaned.Trim();
    }

    /// <summary>
    /// Chuyển đổi bất kỳ file âm thanh nào (MP3, WAV, M4A, OGG...) sang chuẩn 16kHz, 16-bit, mono WAV cho Whisper.
    /// Thống nhất một đường tiền xử lý duy nhất cho cả production và benchmark (không dùng highpass/lowpass).
    /// </summary>
    private async Task ConvertToPcm16kWavAsync(string inputFilePath, string outputWavPath)
    {
        var isWsl = CheckIsWslMode();
        var inputArg = isWsl ? ToWslPath(inputFilePath) : inputFilePath;
        var outputArg = isWsl ? ToWslPath(outputWavPath) : outputWavPath;

        // Lệnh FFmpeg thống nhất: chuyển về 16000Hz (-ar 16000), 1 kênh mono (-ac 1), mã hóa PCM s16le
        var ffmpegArgs = $"-y -i \"{inputArg}\" -ar 16000 -ac 1 -c:a pcm_s16le \"{outputArg}\"";
        _logger.LogInformation("Convert audio sang 16kHz Mono WAV qua FFmpeg (Voice Bandpass Filter 80Hz-8kHz): {Args}", ffmpegArgs);

        try
        {
            await RunProcessAsync(isWsl, "ffmpeg", ffmpegArgs);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Không thể chuyển đổi audio sang 16kHz mono qua FFmpeg.");
            throw new InvalidOperationException($"Lỗi tiền xử lý âm thanh cho Whisper qua FFmpeg: {ex.Message}", ex);
        }

        if (!File.Exists(outputWavPath))
        {
            throw new FileNotFoundException("FFmpeg chạy xong nhưng không tìm thấy file WAV 16kHz đầu ra.");
        }
    }

    /// <summary>
    /// Định dạng TimeSpan thành chuẩn SRT: 00:00:00,000
    /// </summary>
    private static string FormatSrtTime(TimeSpan time)
    {
        return string.Format(CultureInfo.InvariantCulture,
            "{0:00}:{1:00}:{2:00},{3:000}",
            (int)time.TotalHours,
            time.Minutes,
            time.Seconds,
            time.Milliseconds);
    }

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
            throw new InvalidOperationException($"Lỗi xử lý qua {toolName} (ExitCode {process.ExitCode}): {stderr}");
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

