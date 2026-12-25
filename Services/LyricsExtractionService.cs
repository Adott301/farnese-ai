using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using UglyToad.PdfPig;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface ILyricsExtractionService
{
    Task<ExtractLyricsResponse> ExtractFromUrlAsync(string url, string? language = null);
    Task<string> CleanTranscriptAsync(string transcript);
    Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, CancellationToken cancellationToken = default);
    Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, string? language, CancellationToken cancellationToken = default);
}

public class LyricsExtractionService : ILyricsExtractionService
{
    private static long _postProcessGeminiAttempts;
    private static long _postProcessGeminiRejections;

    private readonly ISubtitleService _subtitleService;
    private readonly Kernel? _kernel;
    private readonly ILogger<LyricsExtractionService> _logger;

    public LyricsExtractionService(
        ISubtitleService subtitleService,
        ILogger<LyricsExtractionService> logger,
        Kernel? kernel = null)
    {
        _subtitleService = subtitleService;
        _logger = logger;
        _kernel = kernel;
    }

    public static string ResolveWhisperLanguage(
        string? requestedLanguage,
        string? userPreferredLanguage = "vi",
        string? acceptLanguage = null)
    {
        if (!string.IsNullOrWhiteSpace(requestedLanguage))
        {
            var normalized = requestedLanguage.Trim().ToLowerInvariant();
            if (normalized == "auto") return "auto";
            if (normalized is "vi" or "vi-vn" or "vietnamese" or "tiếng việt" or "tieng viet") return "vi";
            if (normalized is "en" or "en-us" or "en-gb" or "english") return "en";
            return normalized;
        }

        if (!string.IsNullOrWhiteSpace(userPreferredLanguage))
        {
            var pref = userPreferredLanguage.Trim().ToLowerInvariant();
            if (pref.StartsWith("vi", StringComparison.Ordinal) ||
                pref is "vietnamese" or "tiếng việt" or "tieng viet")
            {
                return "vi";
            }

            // Người dùng dùng giao diện ngôn ngữ khác tiếng Việt -> để auto nhận diện ngôn ngữ bài hát
            return "auto";
        }

        if (!string.IsNullOrWhiteSpace(acceptLanguage))
        {
            var accept = acceptLanguage.Trim().ToLowerInvariant();
            if (accept.StartsWith("vi", StringComparison.Ordinal))
            {
                return "vi";
            }
            return "auto";
        }

        // Mặc định hệ thống là giao diện tiếng Việt -> ưu tiên "vi"
        return "vi";
    }

    public async Task<ExtractLyricsResponse> ExtractFromUrlAsync(string url, string? language = null)
    {
        url = await ValidateAndNormalizeExternalUrlAsync(url);
        var whisperLang = ResolveWhisperLanguage(language, userPreferredLanguage: "vi");

        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_Extract", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        _logger.LogInformation("Bắt đầu quy trình trích xuất lời từ URL: {Url} (lang={Lang}, Thư mục tạm: {TempDir})", url, whisperLang, tempDir);

        try
        {
            string rawLyrics = string.Empty;
            string sourceTitle = string.Empty;
            string detectedPlatform = DetectPlatformFromUrl(url);
            string sourceType = string.Empty;
            double? videoDurationSeconds = null;

            // =========================================================================
            // NGUỒN 1 (1.1a): ƯU TIÊN PHỤ ĐỀ THỦ CÔNG DO NGƯỜI ĐĂNG (--write-subs)
            // =========================================================================
            try
            {
                var manualSub = await TryExtractSubtitlesWithYtDlpAsync(url, tempDir, manualOnly: true);
                if (!string.IsNullOrWhiteSpace(manualSub.DetectedTitle))
                    sourceTitle = manualSub.DetectedTitle;
                if (!string.IsNullOrWhiteSpace(manualSub.DetectedPlatform))
                    detectedPlatform = manualSub.DetectedPlatform;
                if (manualSub.DurationSeconds.HasValue)
                    videoDurationSeconds = manualSub.DurationSeconds;

                if (!string.IsNullOrWhiteSpace(manualSub.Lyrics) &&
                    !IsGarbageSubtitleResult(manualSub.RawSubContent, manualSub.Lyrics, videoDurationSeconds))
                {
                    _logger.LogInformation("ĐÃ LẤY ĐƯỢC PHỤ ĐỀ THỦ CÔNG (manual_subs, {Length} ký tự).", manualSub.Lyrics.Length);
                    rawLyrics = manualSub.Lyrics;
                    sourceType = "manual_subs";
                }
                else if (!string.IsNullOrWhiteSpace(manualSub.Lyrics))
                {
                    _logger.LogWarning("Phụ đề manual_subs bị đánh giá là rác/quá ít chữ — tụt xuống nguồn auto_subs.");
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Thử trích xuất manual_subs không thành công, tiếp tục auto_subs.");
            }

            // =========================================================================
            // NGUỒN 2 (1.1b): PHỤ ĐỀ TỰ ĐỘNG (--write-auto-subs)
            // =========================================================================
            if (string.IsNullOrWhiteSpace(rawLyrics))
            {
                try
                {
                    var autoSub = await TryExtractSubtitlesWithYtDlpAsync(url, tempDir, manualOnly: false);
                    if (string.IsNullOrWhiteSpace(sourceTitle) && !string.IsNullOrWhiteSpace(autoSub.DetectedTitle))
                        sourceTitle = autoSub.DetectedTitle;
                    if (!string.IsNullOrWhiteSpace(autoSub.DetectedPlatform))
                        detectedPlatform = autoSub.DetectedPlatform;
                    if (!videoDurationSeconds.HasValue && autoSub.DurationSeconds.HasValue)
                        videoDurationSeconds = autoSub.DurationSeconds;

                    if (!string.IsNullOrWhiteSpace(autoSub.Lyrics) &&
                        !IsGarbageSubtitleResult(autoSub.RawSubContent, autoSub.Lyrics, videoDurationSeconds))
                    {
                        _logger.LogInformation("ĐÃ LẤY ĐƯỢC PHỤ ĐỀ TỰ ĐỘNG (auto_subs, {Length} ký tự).", autoSub.Lyrics.Length);
                        rawLyrics = autoSub.Lyrics;
                        sourceType = "auto_subs";
                    }
                    else if (!string.IsNullOrWhiteSpace(autoSub.Lyrics))
                    {
                        _logger.LogWarning("Phụ đề auto_subs bị đánh giá là rác/quá ít chữ — tụt xuống nguồn Whisper.");
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Thử trích xuất auto_subs không thành công, tiếp tục quy trình Whisper.");
                }
            }

            // =========================================================================
            // NGUỒN 3 (1.1c): FALLBACK - TẢI AUDIO & DÙNG WHISPER
            // =========================================================================
            AudioTranscriptionResult? whisperMeta = null;
            if (string.IsNullOrWhiteSpace(rawLyrics))
            {
                _logger.LogInformation("Không có phụ đề đạt chuẩn. Tiến hành tải audio và nhận dạng qua Whisper (lang={Lang})...", whisperLang);
                var (audioFilePath, detectedAudioTitle, detectedAudioPlatform, audioDuration) = await DownloadAudioWithYtDlpAsync(url, tempDir);
                if (string.IsNullOrWhiteSpace(sourceTitle))
                    sourceTitle = detectedAudioTitle;
                if (!string.IsNullOrWhiteSpace(detectedAudioPlatform))
                    detectedPlatform = detectedAudioPlatform;
                if (!videoDurationSeconds.HasValue && audioDuration.HasValue)
                    videoDurationSeconds = audioDuration;

                try
                {
                    _logger.LogInformation("Bắt đầu nhận diện giọng nói bằng Whisper.net (lang={Lang}) từ file: {AudioFile}", whisperLang, audioFilePath);
                    whisperMeta = await _subtitleService.TranscribeAudioDetailedAsync(audioFilePath, whisperLang);
                    rawLyrics = whisperMeta.PlainText;
                    if (!videoDurationSeconds.HasValue && whisperMeta.AudioDurationSeconds > 0)
                    {
                        videoDurationSeconds = whisperMeta.AudioDurationSeconds;
                    }
                    sourceType = "whisper";
                    _logger.LogInformation(
                        "Whisper nhận diện xong từ {Url} | length={Length} | vad_coverage={VadCoverage:P1}",
                        url, rawLyrics?.Length ?? 0, whisperMeta.VadCoverage);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Whisper.net gặp lỗi khi nhận diện giọng nói từ file audio trích xuất.");
                    throw new InvalidOperationException("Không thể nhận diện giọng nói. Vui lòng thử lại sau.", ex);
                }
            }

            var resolvedVideoTitle = sourceTitle?.Trim() ?? string.Empty;
            var fallbackTitle = string.IsNullOrWhiteSpace(resolvedVideoTitle)
                ? "Nội dung trích xuất từ link"
                : resolvedVideoTitle;

            // B.1: Xóa thẻ *Nhạc*, [Music], ♪ và cụm cảm ơn/kết thúc trước khi đếm từ thật
            var cleanedRawLyrics = CleanExtractionArtifacts(rawLyrics);
            var realRawWordCount = LyricsAnalysisService.CountWords(cleanedRawLyrics);
            var effectiveDurationSeconds = whisperMeta?.AudioDurationSeconds > 0
                ? whisperMeta.AudioDurationSeconds
                : videoDurationSeconds;
            double? coverageWpm = effectiveDurationSeconds is > 1.0
                ? Math.Round(realRawWordCount / (effectiveDurationSeconds.Value / 60.0), 2)
                : null;
            double? vadCoverage = whisperMeta?.VadAvailable == true
                ? Math.Round(whisperMeta.VadCoverage, 4)
                : null;

            const int minimumExtractedWords = 40;
            if (string.IsNullOrWhiteSpace(cleanedRawLyrics) || realRawWordCount < minimumExtractedWords)
            {
                var emptySourceType = string.IsNullOrWhiteSpace(sourceType) ? "whisper" : sourceType;
                _logger.LogWarning(
                    "Trích xuất insufficient | source_type={SourceType} | realWords={RealWords} (< {MinWords}) | coverage_wpm={Coverage} | vad_coverage={VadCoverage}",
                    emptySourceType, realRawWordCount, minimumExtractedWords,
                    coverageWpm?.ToString("F1", CultureInfo.InvariantCulture) ?? "N/A",
                    vadCoverage?.ToString("P1", CultureInfo.InvariantCulture) ?? "N/A");

                var insufficientMessage = realRawWordCount == 0
                    ? "Không tìm thấy lời bài hát trong video này. Vui lòng thử video khác hoặc dán lời bài hát trực tiếp."
                    : $"Lời bài hát trích xuất chỉ có {realRawWordCount} từ thật (tối thiểu {minimumExtractedWords} từ), chưa đủ dữ kiện để tạo kịch bản. Vui lòng thử video khác hoặc dán lời bài hát trực tiếp.";

                return new ExtractLyricsResponse
                {
                    Status = "insufficient",
                    Lyrics = string.Empty,
                    LyricsRaw = string.Empty,
                    SourceTitle = fallbackTitle,
                    VideoTitle = resolvedVideoTitle,
                    Platform = detectedPlatform,
                    SourceType = emptySourceType,
                    UncertainRatio = 1.0,
                    Confidence = "low",
                    RequiresUserReview = string.Equals(emptySourceType, "whisper", StringComparison.OrdinalIgnoreCase),
                    Coverage = coverageWpm,
                    VadCoverage = vadCoverage,
                    Message = insufficientMessage
                };
            }

            // =========================================================================
            // BƯỚC 3: TẠO lyrics_raw (REGEX) + HẬU XỬ LÝ GEMINI ĐỂ HIỂN THỊ
            // =========================================================================
            var geminiCleanedTranscript = await CleanTechnicalTranscriptWithGeminiAsync(cleanedRawLyrics);
            var lyricsRaw = PrepareRawLyricsRegexOnly(cleanedRawLyrics);
            _logger.LogInformation("Bắt đầu hậu xử lý hiển thị (sourceType={SourceType}, realWords={RawWords})...",
                sourceType, LyricsAnalysisService.CountWords(lyricsRaw));

            var finalLyrics = CleanExtractionArtifacts(FormatLyricsLocally(CorrectCommonSpellingMistakes(geminiCleanedTranscript)));
            var realFinalWordCount = LyricsAnalysisService.CountWords(finalLyrics);
            if (realFinalWordCount < minimumExtractedWords)
            {
                _logger.LogWarning(
                    "Trích xuất insufficient sau hậu xử lý | source_type={SourceType} | realWords={RealWords} | vad_coverage={VadCoverage}",
                    sourceType, realFinalWordCount, vadCoverage?.ToString("P1", CultureInfo.InvariantCulture) ?? "N/A");

                return new ExtractLyricsResponse
                {
                    Status = "insufficient",
                    Lyrics = string.Empty,
                    LyricsRaw = string.Empty,
                    SourceTitle = fallbackTitle,
                    VideoTitle = resolvedVideoTitle,
                    Platform = detectedPlatform,
                    SourceType = sourceType,
                    UncertainRatio = 1.0,
                    Confidence = "low",
                    RequiresUserReview = string.Equals(sourceType, "whisper", StringComparison.OrdinalIgnoreCase),
                    Coverage = effectiveDurationSeconds is > 1.0 ? Math.Round(realFinalWordCount / (effectiveDurationSeconds.Value / 60.0), 2) : coverageWpm,
                    VadCoverage = vadCoverage,
                    Message = $"Lời bài hát trích xuất chỉ còn {realFinalWordCount} từ thật (tối thiểu {minimumExtractedWords} từ). Vui lòng thử video khác hoặc dán lời bài hát trực tiếp."
                };
            }

            if (effectiveDurationSeconds is > 1.0)
            {
                coverageWpm = Math.Round(realFinalWordCount / (effectiveDurationSeconds.Value / 60.0), 2);
            }

            var uncertainRatio = CalculateUncertainRatio(finalLyrics);
            var confidence = ComputeConfidence(sourceType, uncertainRatio, coverageWpm, effectiveDurationSeconds, vadCoverage);
            var requiresUserReview = string.Equals(sourceType, "whisper", StringComparison.OrdinalIgnoreCase);

            _logger.LogInformation(
                "Trích xuất hoàn tất | status=ok | source_type={SourceType} | real_words={RealWords} | coverage_wpm={Coverage} | vad_coverage={VadCoverage} | uncertain_ratio={Ratio:F3} | confidence={Confidence} | requires_review={Review} | length={Length}",
                sourceType, realFinalWordCount,
                coverageWpm?.ToString("F1", CultureInfo.InvariantCulture) ?? "N/A",
                vadCoverage?.ToString("P1", CultureInfo.InvariantCulture) ?? "N/A",
                uncertainRatio, confidence, requiresUserReview, finalLyrics.Length);

            return new ExtractLyricsResponse
            {
                Status = "ok",
                Lyrics = finalLyrics,
                LyricsRaw = lyricsRaw,
                SourceTitle = fallbackTitle,
                VideoTitle = resolvedVideoTitle,
                Platform = detectedPlatform,
                SourceType = sourceType,
                UncertainRatio = Math.Round(uncertainRatio, 4),
                Confidence = confidence,
                RequiresUserReview = requiresUserReview,
                Coverage = coverageWpm,
                VadCoverage = vadCoverage
            };
        }
        finally
        {
            // Dọn dẹp thư mục tạm trong khối finally để tránh đầy ổ cứng
            try
            {
                if (Directory.Exists(tempDir))
                {
                    Directory.Delete(tempDir, recursive: true);
                    _logger.LogDebug("Đã dọn dẹp thư mục tạm: {TempDir}", tempDir);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi khi xóa thư mục tạm: {TempDir}", tempDir);
            }
        }
    }

    public Task<string> CleanTranscriptAsync(string transcript) => CleanTechnicalTranscriptWithGeminiAsync(transcript);

    private sealed record SubtitleExtractionAttemptResult(
        string Lyrics,
        string RawSubContent,
        string DetectedTitle,
        string DetectedPlatform,
        double? DurationSeconds);

    private async Task<SubtitleExtractionAttemptResult> TryExtractSubtitlesWithYtDlpAsync(string url, string tempDir, bool manualOnly)
    {
        var timeout = TimeSpan.FromSeconds(45);
        var subDir = Path.Combine(tempDir, manualOnly ? "subs_manual" : "subs_auto");
        Directory.CreateDirectory(subDir);

        _logger.LogInformation("Kiểm tra và thử tải phụ đề ({Mode}) từ URL: {Url}", manualOnly ? "manual_subs" : "auto_subs", url);

        // 1.1a: --write-subs (KHÔNG lấy auto); 1.1b: --write-auto-subs
        var writeFlag = manualOnly ? "--write-subs" : "--write-auto-subs";
        var subArgs = $"--skip-download {writeFlag} --sub-lang \"vi,vi.*,vi-VN,en,en.*,en-US\" --sub-format \"vtt/srt/best\"";

        // Thử chạy yt-dlp (lần 1: cookies Chrome)
        var result = await RunYtDlpAttemptAsync(url, subDir, subArgs + " --cookies-from-browser chrome", timeout, customOutputTemplate: "sub.%(ext)s");

        // Nếu lỗi cookie Chrome, thử Edge hoặc không cookie
        if (!result.Success && (
            result.StdErr.Contains("Could not copy Chrome cookie", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("could not find chrome cookies", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("Browser \"chrome\" not found", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("browser chrome was not found", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("Permission denied", StringComparison.OrdinalIgnoreCase)))
        {
            result = await RunYtDlpAttemptAsync(url, subDir, subArgs + " --cookies-from-browser edge", timeout, customOutputTemplate: "sub.%(ext)s");
            if (!result.Success)
            {
                result = await RunYtDlpAttemptAsync(url, subDir, subArgs, timeout, customOutputTemplate: "sub.%(ext)s");
            }
        }

        // Tìm tất cả các file phụ đề đã tải về
        var subFiles = Directory.GetFiles(subDir, "*.*")
            .Where(f => f.EndsWith(".vtt", StringComparison.OrdinalIgnoreCase) ||
                        f.EndsWith(".srt", StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (subFiles.Count == 0)
        {
            _logger.LogInformation("Video không có phụ đề {Mode} khả dụng ({Url}).", manualOnly ? "thủ công" : "tự động", url);
            return new SubtitleExtractionAttemptResult(string.Empty, string.Empty, result.DetectedTitle, result.DetectedPlatform, result.DurationSeconds);
        }

        // Thứ tự ưu tiên ngôn ngữ phụ đề: vi -> en -> khác
        var chosenFile = subFiles.FirstOrDefault(f => Path.GetFileName(f).Contains(".vi", StringComparison.OrdinalIgnoreCase) ||
                                                      Path.GetFileName(f).Contains("-vi", StringComparison.OrdinalIgnoreCase))
                      ?? subFiles.FirstOrDefault(f => Path.GetFileName(f).Contains(".en", StringComparison.OrdinalIgnoreCase) ||
                                                      Path.GetFileName(f).Contains("-en", StringComparison.OrdinalIgnoreCase))
                      ?? subFiles.First();

        _logger.LogInformation("Đã tìm thấy phụ đề phù hợp ({Mode}): {FileName}", manualOnly ? "manual_subs" : "auto_subs", Path.GetFileName(chosenFile));

        var subContent = await File.ReadAllTextAsync(chosenFile, Encoding.UTF8);
        var parsedLyrics = ParseSubtitleToCleanLyrics(subContent);

        return new SubtitleExtractionAttemptResult(parsedLyrics, subContent, result.DetectedTitle, result.DetectedPlatform, result.DurationSeconds);
    }

    internal static bool IsGarbageSubtitleResult(string rawSubContent, string parsedLyrics, double? videoDurationSeconds)
    {
        if (string.IsNullOrWhiteSpace(parsedLyrics) || parsedLyrics.Trim().Length < 20)
        {
            return true;
        }

        var wordCount = LyricsAnalysisService.CountWords(parsedLyrics);
        if (wordCount < 15)
        {
            return true;
        }

        // Quá ít chữ so với độ dài video (ví dụ video 3 phút = 180s mà chỉ có < 45 từ)
        if (videoDurationSeconds.HasValue && videoDurationSeconds.Value > 30)
        {
            var minExpectedWords = Math.Min(50, Math.Max(15, (int)Math.Floor(videoDurationSeconds.Value * 0.25)));
            if (wordCount < minExpectedWords)
            {
                return true;
            }
        }

        var parsedLines = parsedLyrics
            .Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .ToList();

        // Quá nhiều câu lặp lại (rác / spam lặp)
        if (parsedLines.Count >= 6)
        {
            var uniqueCount = parsedLines.Distinct(StringComparer.OrdinalIgnoreCase).Count();
            if (uniqueCount / (double)parsedLines.Count < 0.25)
            {
                return true;
            }
        }

        // Quá nhiều tag nhạc / âm thanh trong file phụ đề gốc
        if (!string.IsNullOrWhiteSpace(rawSubContent))
        {
            var rawCueLines = rawSubContent
                .Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => l.Trim())
                .Where(l => !l.StartsWith("WEBVTT", StringComparison.OrdinalIgnoreCase) &&
                            !l.StartsWith("Kind:", StringComparison.OrdinalIgnoreCase) &&
                            !l.StartsWith("Language:", StringComparison.OrdinalIgnoreCase) &&
                            !l.Contains("-->") &&
                            !int.TryParse(l, out _))
                .ToList();

            var tagCueCount = rawCueLines.Count(l =>
                (l.StartsWith('[') && l.EndsWith(']')) ||
                (l.StartsWith('(') && l.EndsWith(')')) ||
                l.Contains("♪") || l.Contains("♫"));

            if (rawCueLines.Count >= 5 && tagCueCount / (double)rawCueLines.Count >= 0.60 && wordCount < 40)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// Chuyển đổi file VTT / SRT từ YouTube thành lời bài hát sạch: loại bỏ timestamp, tags, và dòng lặp rolling caption
    /// </summary>
    public static string ParseSubtitleToCleanLyrics(string subContent)
    {
        if (string.IsNullOrWhiteSpace(subContent)) return string.Empty;

        var lines = subContent.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
        var cleanLines = new List<string>();
        string? previousLine = null;

        var timestampRegex = new Regex(@"^\d{1,2}:[0-5]\d(:\d{2})?(\.\d+)?\s*-->\s*\d{1,2}:[0-5]\d(:\d{2})?(\.\d+)?", RegexOptions.Compiled);
        var htmlTagRegex = new Regex(@"<[^>]+>", RegexOptions.Compiled);

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line)) continue;

            // Bỏ qua WebVTT headers và metadata
            if (line.StartsWith("WEBVTT", StringComparison.OrdinalIgnoreCase) ||
                line.StartsWith("Kind:", StringComparison.OrdinalIgnoreCase) ||
                line.StartsWith("Language:", StringComparison.OrdinalIgnoreCase) ||
                line.StartsWith("NOTE", StringComparison.OrdinalIgnoreCase) ||
                line.StartsWith("STYLE", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            // Bỏ qua dòng chỉ là số thứ tự cue
            if (int.TryParse(line, out _)) continue;

            // Bỏ qua dòng timestamp
            if (timestampRegex.IsMatch(line) || line.Contains("-->")) continue;

            // Xóa HTML / VTT inline tags như <00:00:01.000><c>...</c>
            line = htmlTagRegex.Replace(line, "");

            // Decode HTML entities
            line = WebUtility.HtmlDecode(line);

            // Chuẩn hóa khoảng trắng
            line = Regex.Replace(line, @"\s+", " ").Trim();

            if (string.IsNullOrWhiteSpace(line)) continue;

            // Xóa thẻ *Nhạc*, [Music], ♪ nội dòng và bỏ qua nhãn âm thanh / câu cảm ơn kết video
            line = LyricsAnalysisService.StripInlineArtifacts(line);
            if (string.IsNullOrWhiteSpace(line) || LyricsAnalysisService.IsHallucinationLine(line))
            {
                continue;
            }

            // Bỏ qua nhãn âm thanh môi trường còn sót dạng [...] hoặc (...)
            if ((line.StartsWith("[") && line.EndsWith("]")) ||
                (line.StartsWith("(") && line.EndsWith(")")))
            {
                continue;
            }

            // Loại bỏ dòng lặp lại liền kề (xử lý cơ chế rolling 2-line window của YouTube auto-captions)
            if (previousLine != null && (line.Equals(previousLine, StringComparison.OrdinalIgnoreCase) ||
                                         previousLine.EndsWith(line, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            cleanLines.Add(line);
            previousLine = line;
        }

        return string.Join(Environment.NewLine, cleanLines);
    }

    /// <summary>
    /// Chuẩn hóa bản thô chỉ dùng bộ từ điển regex và định dạng dòng (không qua Gemini).
    /// </summary>
    public static string PrepareRawLyricsRegexOnly(string rawLyrics)
    {
        if (string.IsNullOrWhiteSpace(rawLyrics)) return string.Empty;
        var preCleaned = CorrectCommonSpellingMistakes(rawLyrics);
        return FormatLyricsLocally(preCleaned);
    }

    private async Task<string> CleanTechnicalTranscriptWithGeminiAsync(string rawTranscript)
    {
        if (string.IsNullOrWhiteSpace(rawTranscript) || _kernel == null) return rawTranscript;

        try
        {
            var chatService = _kernel.GetRequiredService<IChatCompletionService>();
            var systemPrompt = """
                Đây là một đoạn transcript được trích xuất tự động từ video về chủ đề Công nghệ, AI và Podcast. Có một số từ bị lỗi thành ký tự `[?]`. Hãy dựa vào ngữ cảnh của câu để sửa lại các từ bị lỗi này thành từ tiếng Anh/tiếng Việt chính xác (ví dụ: các tên model AI như Llama, Gemini, GPT, Open-source...). Trả về văn bản đã được sửa hoàn chỉnh, không giải thích dài dòng.

                Chỉ sửa các từ nhận diện sai hoặc ký tự `[?]` bằng cách khôi phục hợp lý theo ngữ cảnh. Giữ nguyên ý nghĩa, thứ tự câu, ngôn ngữ và mọi nội dung khác; không thêm thông tin mới, tiêu đề hay lời dẫn.
                """;
            var history = new ChatHistory(systemPrompt);
            history.AddUserMessage(rawTranscript);
            var settings = new PromptExecutionSettings
            {
                ExtensionData = new Dictionary<string, object>
                {
                    ["maxTokens"] = 8192,
                    ["temperature"] = 0.0
                }
            };

            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            var response = await chatService.GetChatMessageContentAsync(history, settings, cancellationToken: timeout.Token);
            var cleaned = response.Content?.Trim();
            if (!string.IsNullOrWhiteSpace(cleaned)) return cleaned;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Gemini transcript cleanup failed; falling back to extracted transcript.");
        }

        return rawTranscript;
    }

    /// <summary>
    /// Hậu xử lý văn bản để hiển thị: giữ Gemini nhưng siết chặt (chỉ sửa dấu, chính tả rõ ràng, ngắt dòng; CẤM thêm/viết lại/đoán).
    /// Tự động hủy kết quả Gemini nếu số từ tăng &gt; 10% hoặc độ tương đồng thấp.
    /// </summary>
    public async Task<string> PostProcessLyricsAsync(string rawLyrics)
    {
        if (string.IsNullOrWhiteSpace(rawLyrics)) return string.Empty;

        // 1. Áp dụng bảng tra cứu sửa lỗi chính tả ngữ âm cục bộ
        var preCleaned = CorrectCommonSpellingMistakes(rawLyrics);
        var regexFallback = FormatLyricsLocally(preCleaned);

        // 2. Gọi Gemini (Temperature = 0) để sửa dấu/chính tả rõ ràng và ngắt dòng hiển thị
        if (_kernel != null)
        {
            try
            {
                var chatService = _kernel.GetRequiredService<IChatCompletionService>();
                var systemPrompt = """
                    Bạn là biên tập viên hiệu đính chính tả lời bài hát.

                    QUY TẮC BẮT BUỘC:
                    1. Chỉ sửa dấu, chính tả rõ ràng, ngắt dòng theo nhịp hát tự nhiên.
                    2. CẤM thêm từ, CẤM viết lại câu hay đoán chỗ thiếu.
                    3. Câu không rõ giữ nguyên nguyên văn và đánh dấu [?] (bảo toàn mọi dấu [?] có sẵn).
                    4. Giữ đúng nội dung gốc, không thêm lời dẫn dắt, giải thích hay tiêu đề phụ.
                    """;

                var chatHistory = new ChatHistory(systemPrompt);
                chatHistory.AddUserMessage($"Văn bản gốc cần sửa dấu, chính tả rõ ràng và ngắt dòng:\n\n{preCleaned}");

                var executionSettings = new PromptExecutionSettings
                {
                    ExtensionData = new Dictionary<string, object>
                    {
                        { "maxTokens", 4096 },
                        { "temperature", 0.0 }
                    }
                };

                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var response = await chatService.GetChatMessageContentAsync(chatHistory, executionSettings, cancellationToken: cts.Token);
                var aiLyrics = response.Content?.Trim();
                var attempts = Interlocked.Increment(ref _postProcessGeminiAttempts);

                if (!string.IsNullOrWhiteSpace(aiLyrics) && aiLyrics.Length >= 20)
                {
                    if (ShouldRejectPostProcessResult(preCleaned, aiLyrics, out var wordGrowth, out var similarity))
                    {
                        var rejections = Interlocked.Increment(ref _postProcessGeminiRejections);
                        var rejectRate = rejections / (double)attempts;
                        _logger.LogWarning(
                            "PostProcess Gemini stats | rejected={Rejected}/{Attempts} ({RejectRate:P1}) | wordGrowth={Growth:P1} | similarity={Similarity:P2} — dùng bản thô regex.",
                            rejections, attempts, rejectRate, wordGrowth, similarity);
                        return regexFallback;
                    }

                    var currentRejections = Interlocked.Read(ref _postProcessGeminiRejections);
                    _logger.LogInformation(
                        "PostProcess Gemini stats | accepted ({OldLen} -> {NewLen} ký tự, similarity={Similarity:P2}) | rejectedTotal={Rejected}/{Attempts} ({RejectRate:P1}).",
                        rawLyrics.Length, aiLyrics.Length, similarity, currentRejections, attempts, currentRejections / (double)attempts);
                    return aiLyrics;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Gọi Gemini AI hậu xử lý lời bài hát không thành công, sử dụng bản thô regex.");
            }
        }

        // 3. Fallback định dạng cục bộ
        return regexFallback;
    }

    internal static bool ShouldRejectPostProcessResult(
        string preCleaned,
        string aiLyrics,
        out double wordGrowthRatio,
        out double similarity)
    {
        wordGrowthRatio = 0;
        similarity = 1.0;

        var cleanOrig = preCleaned.Replace("[?]", " ");
        var cleanAi = aiLyrics.Replace("[?]", " ");

        var origWords = LyricsAnalysisService.CountWords(cleanOrig);
        var aiWords = LyricsAnalysisService.CountWords(cleanAi);

        if (origWords > 0)
        {
            wordGrowthRatio = (aiWords - origWords) / (double)origWords;
            if (wordGrowthRatio > 0.10)
            {
                similarity = ComputeNormalizedWordSimilarity(cleanOrig, cleanAi);
                return true;
            }
        }

        similarity = ComputeNormalizedWordSimilarity(cleanOrig, cleanAi);
        return similarity < 0.75;
    }

    internal static double ComputeNormalizedWordSimilarity(string a, string b)
    {
        var tokensA = TokenizeNormalizedNoDiacritics(a);
        var tokensB = TokenizeNormalizedNoDiacritics(b);

        if (tokensA.Count == 0 && tokensB.Count == 0) return 1.0;
        if (tokensA.Count == 0 || tokensB.Count == 0) return 0.0;

        var countsA = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var t in tokensA)
        {
            countsA[t] = countsA.GetValueOrDefault(t) + 1;
        }

        int intersection = 0;
        foreach (var t in tokensB)
        {
            if (countsA.TryGetValue(t, out var remaining) && remaining > 0)
            {
                intersection++;
                countsA[t] = remaining - 1;
            }
        }

        return (2.0 * intersection) / (tokensA.Count + tokensB.Count);
    }

    private static List<string> TokenizeNormalizedNoDiacritics(string text)
    {
        var normalized = RemoveVietnameseDiacritics(text).ToLowerInvariant();
        return Regex.Matches(normalized, @"[\p{L}\p{N}]+")
            .Select(m => m.Value)
            .ToList();
    }

    private static string RemoveVietnameseDiacritics(string text)
    {
        var decomposed = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var ch in decomposed)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(ch switch
                {
                    'đ' => 'd',
                    'Đ' => 'D',
                    _ => ch
                });
            }
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>
    /// B.1: Loại bỏ thẻ *Nhạc*, [Music], ♪ và các cụm cảm ơn/kết thúc khỏi lyrics trước khi đếm từ hoặc hiển thị.
    /// </summary>
    internal static string CleanExtractionArtifacts(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var cleaned = new List<string>(lines.Length);
        foreach (var rawLine in lines)
        {
            var line = LyricsAnalysisService.StripInlineArtifacts(rawLine.Trim());
            if (string.IsNullOrEmpty(line))
            {
                if (cleaned.Count > 0 && cleaned[^1] != string.Empty)
                {
                    cleaned.Add(string.Empty);
                }
                continue;
            }

            if (LyricsAnalysisService.IsHallucinationLine(line) || SubtitleService.IsSoundEffectOrArtifact(line))
            {
                continue;
            }

            cleaned.Add(line);
        }

        return string.Join(Environment.NewLine, cleaned).Trim();
    }

    internal static double CalculateUncertainRatio(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return 0.0;

        var markerCount = Regex.Matches(text, Regex.Escape("[?]")).Count;
        var wordCount = LyricsAnalysisService.CountWords(text.Replace("[?]", " "));
        var totalUnits = wordCount + markerCount;
        if (totalUnits <= 0) return 0.0;

        return markerCount / (double)totalUnits;
    }

    internal static string ComputeConfidence(
        string sourceType,
        double uncertainRatio,
        double? coverageWpm = null,
        double? durationSeconds = null,
        double? vadCoverage = null)
    {
        // A.3: Với whisper, mặc định confidence luôn là "low" để nhắc người dùng kiểm tra lại
        if (string.Equals(sourceType, "whisper", StringComparison.OrdinalIgnoreCase))
        {
            return "low";
        }

        // 1. Tỷ lệ đánh dấu [?] cao -> low
        if (uncertainRatio >= 0.20)
        {
            return "low";
        }

        // B.3: Nếu có thời lượng audio/video >= 30s mà độ phủ < 15 từ/phút (vd bài 4 phút dưới 60 từ) -> low
        var lowWordCoverage = durationSeconds is >= 30.0 && coverageWpm.HasValue && coverageWpm.Value < 15.0;
        if (lowWordCoverage)
        {
            return "low";
        }

        return sourceType switch
        {
            "manual_subs" or "document" => uncertainRatio >= 0.05 ? "medium" : "high",
            "auto_subs" => uncertainRatio >= 0.10 ? "low" : "medium",
            _ => uncertainRatio >= 0.10 ? "low" : "medium"
        };
    }

    /// <summary>
    /// Bộ từ điển quy tắc sửa lỗi chính tả phát âm thường gặp trong ca từ tiếng Việt
    /// </summary>
    public static string CorrectCommonSpellingMistakes(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var result = text;
        foreach (var (pattern, replacement) in SpellingCorrectionRules)
        {
            result = Regex.Replace(result, pattern, replacement, RegexOptions.IgnoreCase);
        }

        return result;
    }

    private static readonly (string Pattern, string Replacement)[] SpellingCorrectionRules = new[]
    {
        (@"\b[sS]a\s+[sS]ăm\b", "xa xăm"),
        (@"\b[xX]a\s+[sS]ăm\b", "xa xăm"),
        (@"\b[sS]a\s+[xX]ăm\b", "xa xăm"),
        (@"\b[tT]ràng\s+trai\b", "chàng trai"),
        (@"\b[cC]hàng\s+vỗ\s+tay\b", "tràng vỗ tay"),
        (@"\b[bB]ạc\s+ngàn\b", "bạt ngàn"),
        (@"\b[gG]iai\s+dứt\b", "day dứt"),
        (@"\b[gG]iằn\s+vặt\b", "dằn vặt"),
        (@"\b[xX]ương\s+khói\b", "sương khói"),
        (@"\b[tT]rìm\s+đắm\b", "chìm đắm"),
        (@"\b[tT]rơi\s+vơi\b", "chơi vơi"),
        (@"\b[cC]hống\s+vắng\b", "trống vắng"),
        (@"\b[cC]hôi\s+đi\b", "trôi đi"),
        (@"\b[tT]rân\s+trời\b", "chân trời"),
        (@"\b[xX]ay\s+đắm\b", "say đắm"),
        (@"\b[sS]ay\s+xưa\b", "say sưa"),
        (@"\b[xX]ao\s+xuyến\b", "xao xuyến"),
        (@"\b[sS]ao\s+suyến\b", "xao xuyến"),
        (@"\b[sS]ao\s+xuyến\b", "xao xuyến"),
        (@"\b[xX]ao\s+suyến\b", "xao xuyến"),
        (@"\b[cC]hông\s+gai\b", "chông gai"),
        (@"\b[tT]rông\s+gai\b", "chông gai")
    };

    /// <summary>
    /// Định dạng cục bộ văn bản: Viết hoa chữ cái đầu mỗi câu hát và chuẩn hóa dòng
    /// </summary>
    public static string FormatLyricsLocally(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
        var formatted = new StringBuilder();
        var viCulture = new CultureInfo("vi-VN");

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line))
            {
                formatted.AppendLine();
                continue;
            }

            // Viết hoa chữ cái đầu tiên của câu hát
            if (line.Length > 0 && char.IsLetter(line[0]))
            {
                line = char.ToUpper(line[0], viCulture) + (line.Length > 1 ? line.Substring(1) : string.Empty);
            }

            formatted.AppendLine(line);
        }

        // Loại bỏ hơn 2 dòng trống liên tiếp
        return Regex.Replace(formatted.ToString().Trim(), @"(\r?\n){3,}", "\n\n");
    }

    /// <summary>
    /// Thực thi yt-dlp để tải file audio và chuyển sang mp3
    /// </summary>
    private async Task<(string AudioPath, string Title, string Platform, double? DurationSeconds)> DownloadAudioWithYtDlpAsync(string url, string tempDir)
    {
        var timeout = TimeSpan.FromMinutes(3); // Trường hợp 5: Timeout 3 phút

        // Ưu tiên 1: Thử với cookie Chrome để vượt qua rào cản đăng nhập của Facebook/TikTok/Instagram
        var result = await RunYtDlpAttemptAsync(url, tempDir, "--cookies-from-browser chrome", timeout);

        // Nếu lỗi liên quan đến cookie Chrome (chưa cài Chrome hoặc Chrome đang mở lock DB), thử với Edge hoặc không cookie
        if (!result.Success && (
            result.StdErr.Contains("Could not copy Chrome cookie", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("could not find chrome cookies", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("Browser \"chrome\" not found", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("browser chrome was not found", StringComparison.OrdinalIgnoreCase) ||
            result.StdErr.Contains("Permission denied", StringComparison.OrdinalIgnoreCase)))
        {
            _logger.LogWarning("Không thể lấy cookie từ Chrome ({Error}), thử lại với Edge...", result.StdErr.Split('\n').FirstOrDefault()?.Trim());
            result = await RunYtDlpAttemptAsync(url, tempDir, "--cookies-from-browser edge", timeout);

            if (!result.Success && (result.StdErr.Contains("cookie", StringComparison.OrdinalIgnoreCase) || result.StdErr.Contains("browser", StringComparison.OrdinalIgnoreCase)))
            {
                _logger.LogWarning("Không thể lấy cookie từ Edge, thử lại ở chế độ mặc định không dùng cookie...");
                result = await RunYtDlpAttemptAsync(url, tempDir, "", timeout);
            }
        }

        // Xử lý các lỗi theo đúng yêu cầu:
        var allErr = result.StdErr;

        // Trường hợp 1: Link không hợp lệ / không được hỗ trợ
        if (allErr.Contains("Unsupported URL", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("is not a valid URL", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("URL is not supported", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Link không được hỗ trợ. Vui lòng kiểm tra lại.");
        }

        // Trường hợp 2a: YouTube chặn IP / yêu cầu xác minh bot
        if (IsYouTubeBotOrIpBlock(allErr))
        {
            throw new SourceNotAvailableException(
                "YouTube tạm thời chặn trích xuất tự động từ IP máy chủ (kiểm tra bot). Vui lòng chuyển sang tab Nhập tay và dán lời bài hát để tiếp tục.");
        }

        // Trường hợp 2: Video private hoặc yêu cầu đăng nhập
        if (allErr.Contains("Private video", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("Login required", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("This video is private", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("Sign in to confirm your age", StringComparison.OrdinalIgnoreCase) ||
            allErr.Contains("This content isn't available right now", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Video này bị riêng tư hoặc yêu cầu đăng nhập. Vui lòng thử video khác.");
        }

        // Tìm file mp3 đã tải về
        var mp3Files = Directory.GetFiles(tempDir, "*.mp3");
        if (mp3Files.Length > 0)
        {
            return (mp3Files[0], result.DetectedTitle, result.DetectedPlatform, result.DurationSeconds);
        }

        // Dự phòng: Tìm các file audio khác nếu yt-dlp lưu dưới định dạng m4a, opus, wav...
        var allAudioFiles = Directory.GetFiles(tempDir)
            .Where(f => !f.EndsWith(".part", StringComparison.OrdinalIgnoreCase) && 
                        !f.EndsWith(".ytdl", StringComparison.OrdinalIgnoreCase))
            .ToArray();

        if (allAudioFiles.Length > 0)
        {
            return (allAudioFiles[0], result.DetectedTitle, result.DetectedPlatform, result.DurationSeconds);
        }

        // Trường hợp 3: Không tải được audio
        _logger.LogError("yt-dlp hoàn thành nhưng không tìm thấy file audio. StdErr: {StdErr}", allErr);
        throw new InvalidOperationException("Không thể tải audio từ video này. Vui lòng thử lại.");
    }

    public static bool IsYouTubeBotOrIpBlock(string? stderr)
    {
        if (string.IsNullOrWhiteSpace(stderr)) return false;
        return stderr.Contains("Sign in to confirm you're not a bot", StringComparison.OrdinalIgnoreCase)
            || stderr.Contains("Sign in to confirm you\u2019re not a bot", StringComparison.OrdinalIgnoreCase)
            || stderr.Contains("not a bot", StringComparison.OrdinalIgnoreCase)
            || stderr.Contains("HTTP Error 429", StringComparison.OrdinalIgnoreCase)
            || stderr.Contains("Too Many Requests", StringComparison.OrdinalIgnoreCase)
            || stderr.Contains("HTTP Error 403", StringComparison.OrdinalIgnoreCase);
    }

    private record YtDlpResult(bool Success, string StdOut, string StdErr, string DetectedTitle, string DetectedPlatform, double? DurationSeconds);

    private async Task<YtDlpResult> RunYtDlpAttemptAsync(string url, string tempDir, string extraArgs, TimeSpan timeout, string? customOutputTemplate = null)
    {
        var outputTemplate = Path.Combine(tempDir, customOutputTemplate ?? "audio.%(ext)s");
        var (executable, prefixArgs) = ResolveYtDlpExecutable();

        // Cấu hình tham số yt-dlp
        var argsBuilder = new StringBuilder();
        if (!string.IsNullOrWhiteSpace(prefixArgs))
        {
            argsBuilder.Append(prefixArgs).Append(' ');
        }

        argsBuilder.Append("--js-runtimes deno ");
        if (!extraArgs.Contains("--skip-download", StringComparison.OrdinalIgnoreCase))
        {
            argsBuilder.Append("-x --audio-format mp3 ");
        }
        argsBuilder.Append("--no-playlist --no-simulate --print \"before_dl:VIBESCRIPT_META:%(extractor_key)s|||%(duration)s|||%(title)s\" ");

        if (!string.IsNullOrWhiteSpace(extraArgs))
        {
            argsBuilder.Append(extraArgs).Append(' ');
        }

        argsBuilder.Append($"-o \"{outputTemplate}\" -- \"{url}\"");

        var fullArgs = argsBuilder.ToString();
        _logger.LogInformation("Thực thi yt-dlp: {Exe} {Args}", executable, fullArgs);

        var startInfo = new ProcessStartInfo
        {
            FileName = executable,
            Arguments = fullArgs,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };

        // Đảm bảo thư mục Deno (.deno/bin) nằm trong PATH nếu có
        try
        {
            var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var denoBin = Path.Combine(userProfile, ".deno", "bin");
            if (Directory.Exists(denoBin))
            {
                var existingPath = startInfo.EnvironmentVariables["PATH"] ?? Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
                if (!existingPath.Contains(denoBin, StringComparison.OrdinalIgnoreCase))
                {
                    startInfo.EnvironmentVariables["PATH"] = $"{denoBin};{existingPath}";
                }
            }
        }
        catch { }

        using var process = new Process
        {
            StartInfo = startInfo
        };

        var stdoutBuilder = new StringBuilder();
        var stderrBuilder = new StringBuilder();

        process.OutputDataReceived += (_, e) =>
        {
            if (e.Data != null) stdoutBuilder.AppendLine(e.Data);
        };
        process.ErrorDataReceived += (_, e) =>
        {
            if (e.Data != null) stderrBuilder.AppendLine(e.Data);
        };

        try
        {
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();

            using var cts = new CancellationTokenSource(timeout);
            try
            {
                await process.WaitForExitAsync(cts.Token);
            }
            catch (OperationCanceledException)
            {
                // Trường hợp 5: Timeout quá 3 phút
                _logger.LogWarning("Tiến trình yt-dlp quá thời gian {Timeout}s. Tiến hành dừng process...", timeout.TotalSeconds);
                try
                {
                    process.Kill(entireProcessTree: true);
                }
                catch { }

                throw new TimeoutException("Quá thời gian xử lý. Vui lòng thử video ngắn hơn.");
            }

            var stdout = stdoutBuilder.ToString();
            var stderr = stderrBuilder.ToString();

            // Trích xuất tiêu đề, nền tảng & thời lượng nếu yt-dlp in ra
            var (detectedTitle, detectedPlatform, detectedDuration) = ExtractMetadataFromOutput(stdout);

            return new YtDlpResult(process.ExitCode == 0, stdout, stderr, detectedTitle, detectedPlatform, detectedDuration);
        }
        catch (TimeoutException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi chạy process yt-dlp.");
            return new YtDlpResult(false, string.Empty, ex.Message, string.Empty, string.Empty, null);
        }
    }

    internal static async Task<string> ValidateAndNormalizeExternalUrlAsync(string rawUrl)
    {
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            throw new ArgumentException("URL không được để trống.");
        }

        var trimmed = rawUrl.Trim();
        if (trimmed.StartsWith('-') ||
            trimmed.Any(c => char.IsControl(c) || char.IsWhiteSpace(c) || c == '"' || c == '\'' || c == '`'))
        {
            throw new ArgumentException("URL chứa ký tự không hợp lệ.");
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            throw new ArgumentException("URL không đúng định dạng hợp lệ.");
        }

        if (!string.Equals(uri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Chỉ hỗ trợ liên kết giao thức http hoặc https.");
        }

        if (!string.IsNullOrEmpty(uri.UserInfo) || string.IsNullOrWhiteSpace(uri.Host))
        {
            throw new ArgumentException("URL không hợp lệ.");
        }

        var host = uri.IdnHost.Trim().TrimEnd('.').ToLowerInvariant();
        if (host is "localhost" or "ip6-localhost" or "0.0.0.0" ||
            host.EndsWith(".localhost", StringComparison.Ordinal) ||
            host.EndsWith(".local", StringComparison.Ordinal) ||
            host.EndsWith(".internal", StringComparison.Ordinal) ||
            host.EndsWith(".localdomain", StringComparison.Ordinal))
        {
            throw new ArgumentException("Không cho phép truy cập địa chỉ nội bộ hoặc localhost.");
        }

        if (IPAddress.TryParse(host, out var literalIp))
        {
            if (IsPrivateOrReservedIp(literalIp))
            {
                throw new ArgumentException("Không cho phép truy cập địa chỉ IP nội bộ hoặc riêng tư.");
            }
            return uri.AbsoluteUri;
        }

        try
        {
            var addresses = await Dns.GetHostAddressesAsync(host);
            if (addresses.Length == 0 || addresses.Any(IsPrivateOrReservedIp))
            {
                throw new ArgumentException("Tên miền phân giải về địa chỉ nội bộ không được phép truy cập.");
            }
        }
        catch (ArgumentException)
        {
            throw;
        }
        catch (Exception ex)
        {
            throw new ArgumentException($"Không thể phân giải tên miền của URL '{host}'.", ex);
        }

        return uri.AbsoluteUri;
    }

    private static bool IsPrivateOrReservedIp(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6)
        {
            ip = ip.MapToIPv4();
        }

        if (IPAddress.IsLoopback(ip) || IPAddress.Any.Equals(ip) || IPAddress.IPv6Any.Equals(ip))
        {
            return true;
        }

        if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
        {
            var b = ip.GetAddressBytes();
            if (b[0] == 0) return true;                                  // 0.0.0.0/8
            if (b[0] == 10) return true;                                 // 10.0.0.0/8 (RFC1918)
            if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return true;   // 100.64.0.0/10 (CGNAT)
            if (b[0] == 127) return true;                                // 127.0.0.0/8 (Loopback)
            if (b[0] == 169 && b[1] == 254) return true;                 // 169.254.0.0/16 (Link-local / Cloud metadata)
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return true;    // 172.16.0.0/12 (RFC1918)
            if (b[0] == 192 && b[1] == 168) return true;                 // 192.168.0.0/16 (RFC1918)
            if (b[0] >= 224) return true;                                // Multicast & Reserved
            return false;
        }

        if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6)
        {
            if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast)
            {
                return true;
            }
            var b = ip.GetAddressBytes();
            // fc00::/7 (Unique Local Addresses)
            if ((b[0] & 0xfe) == 0xfc)
            {
                return true;
            }
        }

        return false;
    }

    private static (string Executable, string PrefixArgs) ResolveYtDlpExecutable()
    {
        // 1. Kiểm tra file yt-dlp.exe trên Windows
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var winAppsYtDlp = Path.Combine(localAppData, @"Microsoft\WindowsApps\yt-dlp.exe");
        if (File.Exists(winAppsYtDlp))
        {
            return (winAppsYtDlp, string.Empty);
        }

        // 2. Thử gọi trực tiếp "yt-dlp" trong PATH hệ thống
        try
        {
            using var p = Process.Start(new ProcessStartInfo
            {
                FileName = "yt-dlp",
                Arguments = "--version",
                RedirectStandardOutput = true,
                UseShellExecute = false,
                CreateNoWindow = true
            });
            p?.WaitForExit(1500);
            if (p?.ExitCode == 0)
            {
                return ("yt-dlp", string.Empty);
            }
        }
        catch { }

        // 3. Fallback qua WSL (đã cài đặt ở Bước 1)
        return ("wsl", "yt-dlp");
    }

    private static (string Title, string Platform, double? DurationSeconds) ExtractMetadataFromOutput(string stdout)
    {
        if (string.IsNullOrWhiteSpace(stdout)) return (string.Empty, string.Empty, null);

        var detectedTitle = string.Empty;
        var detectedPlatform = string.Empty;
        double? detectedDuration = null;
        var lines = stdout.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);

        foreach (var line in lines)
        {
            if (line.StartsWith("VIBESCRIPT_META:", StringComparison.Ordinal))
            {
                var payload = line["VIBESCRIPT_META:".Length..];
                var parts = payload.Split("|||", 3, StringSplitOptions.None);
                if (parts.Length >= 2)
                {
                    if (!string.IsNullOrWhiteSpace(parts[0]) && !parts[0].Equals("NA", StringComparison.OrdinalIgnoreCase))
                    {
                        detectedPlatform = NormalizePlatformName(parts[0].Trim());
                    }

                    if (parts.Length == 3)
                    {
                        if (!string.IsNullOrWhiteSpace(parts[1]) &&
                            !parts[1].Equals("NA", StringComparison.OrdinalIgnoreCase) &&
                            double.TryParse(parts[1].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedDur))
                        {
                            detectedDuration = parsedDur;
                        }
                        if (!string.IsNullOrWhiteSpace(parts[2]) && !parts[2].Equals("NA", StringComparison.OrdinalIgnoreCase))
                        {
                            detectedTitle = parts[2].Trim();
                        }
                    }
                    else if (!string.IsNullOrWhiteSpace(parts[1]) && !parts[1].Equals("NA", StringComparison.OrdinalIgnoreCase))
                    {
                        detectedTitle = parts[1].Trim();
                    }
                }
            }
            else if (string.IsNullOrWhiteSpace(detectedTitle) &&
                     line.StartsWith("[download] Destination:", StringComparison.OrdinalIgnoreCase))
            {
                var filename = Path.GetFileNameWithoutExtension(line.Replace("[download] Destination:", "").Trim());
                if (!string.IsNullOrWhiteSpace(filename) &&
                    !filename.Equals("audio", StringComparison.OrdinalIgnoreCase) &&
                    !filename.StartsWith("sub.", StringComparison.OrdinalIgnoreCase))
                {
                    detectedTitle = filename;
                }
            }
        }

        return (detectedTitle, detectedPlatform, detectedDuration);
    }

    private static string DetectPlatformFromUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return string.Empty;
        }

        var host = uri.Host.ToLowerInvariant();
        if (host.Contains("youtube.com") || host.Contains("youtu.be")) return "YouTube";
        if (host.Contains("tiktok.com")) return "TikTok";
        if (host.Contains("facebook.com") || host.Contains("fb.watch")) return "Facebook";
        if (host.Contains("instagram.com")) return "Instagram";
        if (host.Contains("soundcloud.com")) return "SoundCloud";
        if (host.Contains("spotify.com")) return "Spotify";
        if (host.Contains("zingmp3.vn")) return "Zing MP3";
        if (host.Contains("nhaccuatui.com")) return "NhacCuaTui";
        return host.Replace("www.", string.Empty);
    }

    private static string NormalizePlatformName(string extractorKey)
    {
        var lower = extractorKey.ToLowerInvariant();
        if (lower.Contains("youtube")) return "YouTube";
        if (lower.Contains("tiktok")) return "TikTok";
        if (lower.Contains("facebook")) return "Facebook";
        if (lower.Contains("instagram")) return "Instagram";
        if (lower.Contains("soundcloud")) return "SoundCloud";
        return extractorKey;
    }

    private static readonly HashSet<string> VideoAudioExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".mov", ".webm", ".mkv", ".avi", ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg"
    };

    private static readonly HashSet<string> DocumentExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".docx", ".txt"
    };

    private const long MaxMediaFileSizeBytes = 50 * 1024 * 1024; // 50 MB
    private const long MaxDocFileSizeBytes = 10 * 1024 * 1024;   // 10 MB

    public Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, CancellationToken cancellationToken = default)
        => ExtractFromFileAsync(file, language: null, cancellationToken);

    public async Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, string? language, CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            throw new ArgumentException("File tải lên không hợp lệ hoặc rỗng.", nameof(file));
        }

        var whisperLang = ResolveWhisperLanguage(language, userPreferredLanguage: "vi");
        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext))
        {
            throw new InvalidOperationException("Không thể xác định phần mở rộng của file tải lên.");
        }

        ext = ext.ToLowerInvariant();

        // 1. Xử lý Video / Audio
        if (VideoAudioExtensions.Contains(ext))
        {
            if (file.Length > MaxMediaFileSizeBytes)
            {
                throw new InvalidOperationException($"File âm thanh/video vượt quá dung lượng tối đa 50MB ({file.Length / (1024 * 1024)}MB). Vui lòng chọn file ngắn hơn.");
            }

            var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_Upload", Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);
            var tempFilePath = Path.Combine(tempDir, file.FileName);

            _logger.LogInformation("Lưu file upload video/audio: {FileName} ({Size} bytes, lang={Lang}) vào {TempPath}",
                file.FileName, file.Length, whisperLang, tempFilePath);

            try
            {
                await using (var stream = new FileStream(tempFilePath, FileMode.Create))
                {
                    await file.CopyToAsync(stream, cancellationToken);
                }

                _logger.LogInformation("Bắt đầu nhận diện giọng nói Whisper (lang={Lang}) từ file upload: {TempPath}", whisperLang, tempFilePath);
                var uploadWhisperMeta = await _subtitleService.TranscribeAudioDetailedAsync(tempFilePath, whisperLang, cancellationToken);
                var cleanedUploadRaw = CleanExtractionArtifacts(uploadWhisperMeta.PlainText);
                var uploadRealWords = LyricsAnalysisService.CountWords(cleanedUploadRaw);
                double? uploadCoverageWpm = uploadWhisperMeta.AudioDurationSeconds > 1.0
                    ? Math.Round(uploadRealWords / (uploadWhisperMeta.AudioDurationSeconds / 60.0), 2)
                    : null;
                double? uploadVadCoverage = uploadWhisperMeta.VadAvailable
                    ? Math.Round(uploadWhisperMeta.VadCoverage, 4)
                    : null;

                const int minUploadRealWords = 40;
                if (string.IsNullOrWhiteSpace(cleanedUploadRaw) || uploadRealWords < minUploadRealWords)
                {
                    _logger.LogWarning(
                        "Trích xuất upload insufficient | file={FileName} | realWords={RealWords} (< {MinWords}) | coverage_wpm={Coverage} | vad_coverage={VadCoverage}",
                        file.FileName, uploadRealWords, minUploadRealWords,
                        uploadCoverageWpm?.ToString("F1", CultureInfo.InvariantCulture) ?? "N/A",
                        uploadVadCoverage?.ToString("P1", CultureInfo.InvariantCulture) ?? "N/A");

                    return new ExtractLyricsResponse
                    {
                        Status = "insufficient",
                        Lyrics = string.Empty,
                        LyricsRaw = string.Empty,
                        SourceTitle = file.FileName,
                        VideoTitle = Path.GetFileNameWithoutExtension(file.FileName),
                        Platform = "Upload",
                        SourceType = "whisper",
                        UncertainRatio = 1.0,
                        Confidence = "low",
                        RequiresUserReview = true,
                        Coverage = uploadCoverageWpm,
                        VadCoverage = uploadVadCoverage,
                        Message = uploadRealWords == 0
                            ? "Không nhận diện được lời bài hát/giọng nói trong file tải lên. Vui lòng thử file khác hoặc dán lời bài hát trực tiếp."
                            : $"Nội dung nhận diện chỉ có {uploadRealWords} từ thật (tối thiểu {minUploadRealWords} từ), chưa đủ dữ kiện. Vui lòng thử file khác hoặc dán lời bài hát trực tiếp."
                    };
                }

                var lyricsRaw = PrepareRawLyricsRegexOnly(cleanedUploadRaw);
                _logger.LogInformation("Bắt đầu hậu xử lý hiển thị file upload: {FileName}", file.FileName);
                var finalLyrics = CleanExtractionArtifacts(await PostProcessLyricsAsync(cleanedUploadRaw)).Trim();
                var finalUploadWords = LyricsAnalysisService.CountWords(finalLyrics);
                if (uploadWhisperMeta.AudioDurationSeconds > 1.0)
                {
                    uploadCoverageWpm = Math.Round(finalUploadWords / (uploadWhisperMeta.AudioDurationSeconds / 60.0), 2);
                }

                var uncertainRatio = CalculateUncertainRatio(finalLyrics);
                var confidence = ComputeConfidence(
                    "whisper",
                    uncertainRatio,
                    uploadCoverageWpm,
                    uploadWhisperMeta.AudioDurationSeconds > 0 ? uploadWhisperMeta.AudioDurationSeconds : null,
                    uploadVadCoverage);

                _logger.LogInformation(
                    "Trích xuất upload hoàn tất | source_type=whisper | real_words={RealWords} | coverage_wpm={Coverage} | vad_coverage={VadCoverage} | uncertain_ratio={Ratio:F3} | confidence={Confidence} | requires_review=true",
                    finalUploadWords,
                    uploadCoverageWpm?.ToString("F1", CultureInfo.InvariantCulture) ?? "N/A",
                    uploadVadCoverage?.ToString("P1", CultureInfo.InvariantCulture) ?? "N/A",
                    uncertainRatio,
                    confidence);

                return new ExtractLyricsResponse
                {
                    Status = "ok",
                    Lyrics = finalLyrics,
                    LyricsRaw = lyricsRaw,
                    SourceTitle = file.FileName,
                    VideoTitle = Path.GetFileNameWithoutExtension(file.FileName),
                    Platform = "Upload",
                    SourceType = "whisper",
                    UncertainRatio = Math.Round(uncertainRatio, 4),
                    Confidence = confidence,
                    RequiresUserReview = true,
                    Coverage = uploadCoverageWpm,
                    VadCoverage = uploadVadCoverage,
                    Message = null
                };
            }
            finally
            {
                try
                {
                    if (File.Exists(tempFilePath)) File.Delete(tempFilePath);
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch (Exception cleanupEx)
                {
                    _logger.LogWarning(cleanupEx, "Không thể dọn dẹp thư mục tạm sau khi xử lý upload: {TempDir}", tempDir);
                }
            }
        }

        // 2. Xử lý Tài liệu văn bản (PDF, DOCX, TXT)
        if (DocumentExtensions.Contains(ext))
        {
            if (file.Length > MaxDocFileSizeBytes)
            {
                throw new InvalidOperationException($"File tài liệu vượt quá dung lượng tối đa 10MB ({file.Length / (1024 * 1024)}MB).");
            }

            _logger.LogInformation("Trích xuất văn bản từ tài liệu upload: {FileName} ({Extension})", file.FileName, ext);

            string extractedText;
            await using var stream = file.OpenReadStream();

            if (ext == ".pdf")
            {
                extractedText = ExtractTextFromPdf(stream);
            }
            else if (ext == ".docx")
            {
                extractedText = ExtractTextFromDocx(stream);
            }
            else if (ext == ".txt")
            {
                using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
                extractedText = await reader.ReadToEndAsync(cancellationToken);
            }
            else
            {
                throw new InvalidOperationException($"Định dạng tài liệu '{ext}' không được hỗ trợ.");
            }

            extractedText = extractedText?.Trim() ?? string.Empty;

            if (string.IsNullOrWhiteSpace(extractedText))
            {
                throw new InvalidOperationException($"Không tìm thấy nội dung văn bản trong tài liệu '{file.FileName}'. File có thể là file scan dạng ảnh hoặc rỗng.");
            }

            var cleanedDocRaw = CleanExtractionArtifacts(extractedText);
            var docRealWords = LyricsAnalysisService.CountWords(cleanedDocRaw);
            if (docRealWords < 40)
            {
                return new ExtractLyricsResponse
                {
                    Status = "insufficient",
                    Lyrics = string.Empty,
                    LyricsRaw = string.Empty,
                    SourceTitle = file.FileName,
                    VideoTitle = Path.GetFileNameWithoutExtension(file.FileName),
                    Platform = "Upload",
                    SourceType = "document",
                    UncertainRatio = 1.0,
                    Confidence = "low",
                    Message = $"Tài liệu chỉ có {docRealWords} từ thật (tối thiểu 40 từ), chưa đủ dữ kiện. Vui lòng tải file đầy đủ hơn hoặc dán lời bài hát trực tiếp."
                };
            }

            var lyricsRaw = PrepareRawLyricsRegexOnly(cleanedDocRaw);
            var cleanDocLyrics = CleanExtractionArtifacts(await PostProcessLyricsAsync(cleanedDocRaw));
            var uncertainRatio = CalculateUncertainRatio(cleanDocLyrics);
            var confidence = ComputeConfidence("document", uncertainRatio);

            return new ExtractLyricsResponse
            {
                Lyrics = cleanDocLyrics,
                LyricsRaw = lyricsRaw,
                SourceTitle = file.FileName,
                VideoTitle = Path.GetFileNameWithoutExtension(file.FileName),
                Platform = "Upload",
                SourceType = "document",
                UncertainRatio = Math.Round(uncertainRatio, 4),
                Confidence = confidence,
                Message = null
            };
        }

        // 3. Định dạng không được hỗ trợ
        throw new InvalidOperationException(
            $"Định dạng file '{ext}' không được hỗ trợ. Vui lòng tải lên Video/Audio (.mp4, .mov, .webm, .mp3, .wav, .m4a) hoặc Tài liệu (.pdf, .docx, .txt).");
    }

    private static string ExtractTextFromPdf(Stream stream)
    {
        try
        {
            using var document = PdfDocument.Open(stream);
            var sb = new StringBuilder();
            foreach (var page in document.GetPages())
            {
                if (!string.IsNullOrWhiteSpace(page.Text))
                {
                    sb.AppendLine(page.Text);
                }
            }
            return sb.ToString().Trim();
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException("Không thể đọc nội dung file PDF. Vui lòng kiểm tra file không bị mã hóa/khóa mật khẩu.", ex);
        }
    }

    private static string ExtractTextFromDocx(Stream stream)
    {
        try
        {
            using var wordDoc = WordprocessingDocument.Open(stream, false);
            var body = wordDoc.MainDocumentPart?.Document?.Body;
            if (body == null) return string.Empty;

            var sb = new StringBuilder();
            foreach (var para in body.Elements<Paragraph>())
            {
                var text = para.InnerText;
                if (!string.IsNullOrWhiteSpace(text))
                {
                    sb.AppendLine(text);
                }
            }
            return sb.ToString().Trim();
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException("Không thể đọc nội dung file DOCX. Vui lòng kiểm tra file có hợp lệ hay không.", ex);
        }
    }
}
