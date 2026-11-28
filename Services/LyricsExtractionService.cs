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
    Task<ExtractLyricsResponse> ExtractFromUrlAsync(string url);
    Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, CancellationToken cancellationToken = default);
}

public class LyricsExtractionService : ILyricsExtractionService
{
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

    public async Task<ExtractLyricsResponse> ExtractFromUrlAsync(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            throw new ArgumentException("URL không được để trống.", nameof(url));
        }

        url = url.Trim();

        var tempDir = Path.Combine(Path.GetTempPath(), "VibeScript_Extract", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        _logger.LogInformation("Bắt đầu quy trình trích xuất lời từ URL: {Url} (Thư mục tạm: {TempDir})", url, tempDir);

        try
        {
            string rawLyrics = string.Empty;
            string sourceTitle = string.Empty;

            // =========================================================================
            // BƯỚC 1: ƯU TIÊN LẤY PHỤ ĐỀ CÓ SẴN TỪ YOUTUBE (NẾU CÓ)
            // =========================================================================
            try
            {
                var (subLyrics, detectedSubTitle) = await TryExtractSubtitlesWithYtDlpAsync(url, tempDir);
                if (!string.IsNullOrWhiteSpace(subLyrics) && subLyrics.Trim().Length >= 20)
                {
                    _logger.LogInformation("ĐÃ LẤY ĐƯỢC PHỤ ĐỀ CÓ SẴN TỪ YOUTUBE! ({Length} ký tự). Bỏ qua bước tải audio và chạy Whisper.", subLyrics.Length);
                    rawLyrics = subLyrics;
                    sourceTitle = detectedSubTitle;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Thử trích xuất phụ đề YouTube không thành công, tiếp tục quy trình nhận diện Whisper.");
            }

            // =========================================================================
            // BƯỚC 2: FALLBACK - NẾU KHÔNG CÓ PHỤ ĐỀ, TẢI AUDIO & DÙNG WHISPER (TIẾNG VIỆT)
            // =========================================================================
            if (string.IsNullOrWhiteSpace(rawLyrics))
            {
                _logger.LogInformation("Video không có phụ đề sẵn có. Tiến hành tải audio và chuyển đổi giọng nói qua Whisper (tiếng Việt)...");
                var (audioFilePath, detectedAudioTitle) = await DownloadAudioWithYtDlpAsync(url, tempDir);
                if (string.IsNullOrWhiteSpace(sourceTitle))
                {
                    sourceTitle = detectedAudioTitle;
                }

                try
                {
                    _logger.LogInformation("Bắt đầu nhận diện giọng nói bằng Whisper.net (tiếng Việt) từ file: {AudioFile}", audioFilePath);
                    rawLyrics = await _subtitleService.TranscribeAudioToTextAsync(audioFilePath, "vi");
                    _logger.LogInformation("=== [Whisper Extraction Output for {Url}] (Length: {Length}) ===\n{Lyrics}",
                        url, rawLyrics?.Length ?? 0, rawLyrics);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Whisper.net gặp lỗi khi nhận diện giọng nói từ file audio trích xuất.");
                    throw new InvalidOperationException("Không thể nhận diện giọng nói. Vui lòng thử lại sau.", ex);
                }
            }

            if (string.IsNullOrWhiteSpace(rawLyrics) || rawLyrics.Trim().Length < 20)
            {
                _logger.LogWarning("Không tìm thấy lời bài hát hoặc độ dài quá ngắn (< 20 ký tự): {Length}", rawLyrics?.Trim().Length ?? 0);
                return new ExtractLyricsResponse
                {
                    Lyrics = string.Empty,
                    SourceTitle = string.IsNullOrWhiteSpace(sourceTitle) ? "Nội dung trích xuất từ link" : sourceTitle,
                    Message = "Không tìm thấy lời bài hát trong video này. Vui lòng thử video khác hoặc dán lời bài hát trực tiếp."
                };
            }

            // =========================================================================
            // BƯỚC 3: HẬU XỬ LÝ - SỬA LỖI CHÍNH TẢ & ĐỊNH DẠNG CÂU HÁT (GEMINI / TỪ ĐIỂN)
            // =========================================================================
            _logger.LogInformation("Bắt đầu hậu xử lý, sửa lỗi chính tả và format lại văn bản lời bài hát...");
            var finalLyrics = await PostProcessLyricsAsync(rawLyrics);

            _logger.LogInformation("Trích xuất và hoàn thiện lời bài hát thành công: {Length} ký tự.", finalLyrics.Length);

            return new ExtractLyricsResponse
            {
                Lyrics = finalLyrics,
                SourceTitle = string.IsNullOrWhiteSpace(sourceTitle) ? "Nội dung trích xuất từ link" : sourceTitle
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

    /// <summary>
    /// Ưu tiên 1: Thử trích xuất phụ đề (thủ công hoặc auto-generated) có sẵn từ YouTube bằng yt-dlp
    /// </summary>
    private async Task<(string Lyrics, string DetectedTitle)> TryExtractSubtitlesWithYtDlpAsync(string url, string tempDir)
    {
        var timeout = TimeSpan.FromSeconds(45);
        var subDir = Path.Combine(tempDir, "subs");
        Directory.CreateDirectory(subDir);

        _logger.LogInformation("Kiểm tra và thử tải phụ đề có sẵn từ URL: {Url}", url);

        // Tham số yt-dlp chỉ tải phụ đề, không tải luồng video/audio:
        var subArgs = "--skip-download --write-subs --write-auto-subs --sub-lang \"vi,vi.*,vi-VN,en,en.*,en-US\" --sub-format \"vtt/srt/best\"";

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
            _logger.LogInformation("Video không có file phụ đề nào khả dụng ({Url}).", url);
            return (string.Empty, result.DetectedTitle);
        }

        // Thứ tự ưu tiên ngôn ngữ phụ đề:
        // 1. Phụ đề tiếng Việt (*vi*.vtt, *vi*.srt)
        // 2. Phụ đề tiếng Anh (*en*.vtt, *en*.srt)
        // 3. Phụ đề bất kỳ khác
        var chosenFile = subFiles.FirstOrDefault(f => Path.GetFileName(f).Contains(".vi", StringComparison.OrdinalIgnoreCase) ||
                                                      Path.GetFileName(f).Contains("-vi", StringComparison.OrdinalIgnoreCase))
                      ?? subFiles.FirstOrDefault(f => Path.GetFileName(f).Contains(".en", StringComparison.OrdinalIgnoreCase) ||
                                                      Path.GetFileName(f).Contains("-en", StringComparison.OrdinalIgnoreCase))
                      ?? subFiles.First();

        _logger.LogInformation("Đã tìm thấy phụ đề phù hợp: {FileName}", Path.GetFileName(chosenFile));

        var subContent = await File.ReadAllTextAsync(chosenFile, Encoding.UTF8);
        var parsedLyrics = ParseSubtitleToCleanLyrics(subContent);

        if (!string.IsNullOrWhiteSpace(parsedLyrics) && parsedLyrics.Trim().Length >= 20)
        {
            _logger.LogInformation("Phụ đề đã được trích xuất và lọc sạch: {Length} ký tự.", parsedLyrics.Length);
            return (parsedLyrics, result.DetectedTitle);
        }

        _logger.LogWarning("Nội dung phụ đề sau khi parse quá ngắn (< 20 ký tự). Bỏ qua phụ đề.");
        return (string.Empty, result.DetectedTitle);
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

            // Bỏ qua nhãn âm thanh môi trường
            if ((line.StartsWith("[") && line.EndsWith("]")) ||
                (line.StartsWith("(") && line.EndsWith(")")))
            {
                var inner = line[1..^1].Trim().ToLowerInvariant();
                if (inner.Contains("nhạc") || inner.Contains("music") ||
                    inner.Contains("vỗ tay") || inner.Contains("applause") ||
                    inner.Contains("âm thanh") || inner.Contains("tiếng"))
                {
                    continue;
                }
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
    /// Hậu xử lý văn bản: Sửa lỗi chính tả tiếng Việt phát âm thường gặp và định dạng lại cấu trúc câu hát.
    /// Ưu tiên dùng Gemini AI (Semantic Kernel) nếu có cấu hình, kết hợp bộ từ điển chuẩn hóa cục bộ.
    /// </summary>
    public async Task<string> PostProcessLyricsAsync(string rawLyrics)
    {
        if (string.IsNullOrWhiteSpace(rawLyrics)) return string.Empty;

        // 1. Áp dụng bảng tra cứu sửa lỗi chính tả ngữ âm cục bộ
        var preCleaned = CorrectCommonSpellingMistakes(rawLyrics);

        // 2. Nếu có Gemini AI Kernel, gọi AI để biên tập & định dạng câu hát chuyên nghiệp
        if (_kernel != null)
        {
            try
            {
                var chatService = _kernel.GetRequiredService<IChatCompletionService>();
                var systemPrompt = """
                    Bạn là một chuyên gia biên tập lời bài hát và hiệu đính văn bản tiếng Việt chuẩn mực.
                    Nhiệm vụ của bạn là nhận lời bài hát thô (trích xuất từ phụ đề tự động hoặc AI nhận diện giọng nói) và hiệu đính thành bản lời bài hát hoàn chỉnh, chuẩn xác nhất.

                    QUY TẮC BẮT BUỘC:
                    1. SỬA LỖI CHÍNH TẢ & PHÁT ÂM:
                       - Sửa các lỗi nghe nhầm âm tiết tiếng Việt thường gặp (ví dụ: "sa săm" -> "xa xăm", nhầm lẫn giữa s/x, tr/ch, d/gi/r).
                    2. ĐỊNH DẠNG LỜI BÀI HÁT:
                       - Tách dòng theo từng câu hát / nhịp điệu bài hát một cách tự nhiên.
                       - Viết hoa chữ cái đầu mỗi câu hát.
                       - Giữa các khổ hát (đoạn/verse, điệp khúc/chorus) phân cách bằng 1 dòng trống.
                       - Thêm dấu câu nhẹ nhàng và chuẩn mực theo ngữ cảnh.
                    3. BẢO TOÀN LỜI GỐC:
                       - Tuyệt đối giữ đúng 100% nội dung gốc bài hát, không tự ý sáng tác thêm câu lời mới, không tự ý dịch bài hát.
                       - Loại bỏ hoàn toàn các ký hiệu âm thanh hay watermark phụ đề còn sót (như [nhạc], [vỗ tay], phụ đề bởi amara.org...).
                       - CHỈ TRẢ VỀ DUY NHẤT LỜI BÀI HÁT ĐÃ ĐƯỢC CHUẨN HÓA. Tuyệt đối không thêm bất kỳ lời dẫn dắt, giải thích, hay tiêu đề phụ (như "Dưới đây là...", "Lời bài hát:", "Verse 1:").
                    """;

                var chatHistory = new ChatHistory(systemPrompt);
                chatHistory.AddUserMessage($"DƯỚI ĐÂY LÀ LỜI BÀI HÁT THÔ CẦN BIÊN TẬP:\n\n{preCleaned}");

                var executionSettings = new PromptExecutionSettings
                {
                    ExtensionData = new Dictionary<string, object>
                    {
                        { "maxTokens", 4096 },
                        { "temperature", 0.2 }
                    }
                };

                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var response = await chatService.GetChatMessageContentAsync(chatHistory, executionSettings, cancellationToken: cts.Token);
                var aiLyrics = response.Content?.Trim();

                if (!string.IsNullOrWhiteSpace(aiLyrics) && aiLyrics.Length >= 20)
                {
                    _logger.LogInformation("Gemini AI đã hoàn thành hậu xử lý lời bài hát ({OldLen} -> {NewLen} ký tự)",
                        rawLyrics.Length, aiLyrics.Length);
                    return aiLyrics;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Gọi Gemini AI hậu xử lý lời bài hát không thành công, sử dụng bộ định dạng cục bộ.");
            }
        }

        // 3. Fallback định dạng cục bộ
        return FormatLyricsLocally(preCleaned);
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
    private async Task<(string AudioPath, string Title)> DownloadAudioWithYtDlpAsync(string url, string tempDir)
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
            return (mp3Files[0], result.DetectedTitle);
        }

        // Dự phòng: Tìm các file audio khác nếu yt-dlp lưu dưới định dạng m4a, opus, wav...
        var allAudioFiles = Directory.GetFiles(tempDir)
            .Where(f => !f.EndsWith(".part", StringComparison.OrdinalIgnoreCase) && 
                        !f.EndsWith(".ytdl", StringComparison.OrdinalIgnoreCase))
            .ToArray();

        if (allAudioFiles.Length > 0)
        {
            return (allAudioFiles[0], result.DetectedTitle);
        }

        // Trường hợp 3: Không tải được audio
        _logger.LogError("yt-dlp hoàn thành nhưng không tìm thấy file audio. StdErr: {StdErr}", allErr);
        throw new InvalidOperationException("Không thể tải audio từ video này. Vui lòng thử lại.");
    }

    private record YtDlpResult(bool Success, string StdOut, string StdErr, string DetectedTitle);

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
        argsBuilder.Append("--no-playlist ");

        if (!string.IsNullOrWhiteSpace(extraArgs))
        {
            argsBuilder.Append(extraArgs).Append(' ');
        }

        argsBuilder.Append($"-o \"{outputTemplate}\" \"{url}\"");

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

            // Trích xuất tiêu đề nếu yt-dlp in ra
            var detectedTitle = ExtractTitleFromOutput(stdout);

            return new YtDlpResult(process.ExitCode == 0, stdout, stderr, detectedTitle);
        }
        catch (TimeoutException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi chạy process yt-dlp.");
            return new YtDlpResult(false, string.Empty, ex.Message, string.Empty);
        }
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

    private static string ExtractTitleFromOutput(string stdout)
    {
        if (string.IsNullOrWhiteSpace(stdout)) return string.Empty;

        var lines = stdout.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
        foreach (var line in lines)
        {
            // Các pattern in title thường gặp của yt-dlp:
            // [download] Destination: ...
            // [youtube] Extracting URL: ...
            if (line.StartsWith("[download] Destination:", StringComparison.OrdinalIgnoreCase))
            {
                var filename = Path.GetFileNameWithoutExtension(line.Replace("[download] Destination:", "").Trim());
                if (!string.IsNullOrWhiteSpace(filename) && !filename.Equals("audio", StringComparison.OrdinalIgnoreCase))
                {
                    return filename;
                }
            }
        }

        return string.Empty;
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

    public async Task<ExtractLyricsResponse> ExtractFromFileAsync(IFormFile file, CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            throw new ArgumentException("File tải lên không hợp lệ hoặc rỗng.", nameof(file));
        }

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

            _logger.LogInformation("Lưu file upload video/audio: {FileName} ({Size} bytes) vào {TempPath}",
                file.FileName, file.Length, tempFilePath);

            try
            {
                await using (var stream = new FileStream(tempFilePath, FileMode.Create))
                {
                    await file.CopyToAsync(stream, cancellationToken);
                }

                _logger.LogInformation("Bắt đầu nhận diện giọng nói Whisper từ file upload: {TempPath}", tempFilePath);
                var transcribedText = await _subtitleService.TranscribeAudioToTextAsync(tempFilePath, "vi", cancellationToken);

                if (string.IsNullOrWhiteSpace(transcribedText) || transcribedText.Trim().Length < 10)
                {
                    _logger.LogWarning("Không nhận diện được nội dung hoặc quá ngắn từ file {FileName}", file.FileName);
                    return new ExtractLyricsResponse
                    {
                        Lyrics = string.Empty,
                        SourceTitle = file.FileName,
                        Message = "Không nhận diện được giọng nói trong file hoặc âm lượng quá nhỏ. Vui lòng thử file khác."
                    };
                }

                _logger.LogInformation("Bắt đầu hậu xử lý, sửa lỗi chính tả file upload: {FileName}", file.FileName);
                var finalLyrics = await PostProcessLyricsAsync(transcribedText);

                return new ExtractLyricsResponse
                {
                    Lyrics = finalLyrics.Trim(),
                    SourceTitle = file.FileName,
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

            var cleanDocLyrics = await PostProcessLyricsAsync(extractedText);

            return new ExtractLyricsResponse
            {
                Lyrics = cleanDocLyrics,
                SourceTitle = file.FileName,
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
