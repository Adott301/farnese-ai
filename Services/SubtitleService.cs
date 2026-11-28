using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Whisper.net;
using Whisper.net.Ggml;

namespace VibeScript.Api.Services;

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
}

public class SubtitleService : ISubtitleService
{
    private readonly IWebHostEnvironment _environment;
    private readonly IConfiguration _configuration;
    private readonly HttpClient _httpClient;
    private readonly ILogger<SubtitleService> _logger;

    private static readonly SemaphoreSlim _downloadLock = new(1, 1);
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

            _logger.LogInformation("Khởi tạo WhisperFactory với model: {ModelPath}", modelPath);
            using var whisperFactory = WhisperFactory.FromPath(modelPath);

            var builder = whisperFactory.CreateBuilder();

            // 1. Tắt ConditionOnPreviousText (WithNoContext) để ngăn chặn hiệu ứng dây chuyền ảo giác
            builder.WithNoContext();

            // 2. Điều chỉnh tham số NoSpeechThreshold (mặc định 0.45f)
            var noSpeechThreshold = 0.45f;
            if (float.TryParse(_configuration["Whisper:NoSpeechThreshold"], NumberStyles.Float, CultureInfo.InvariantCulture, out var customThreshold))
            {
                noSpeechThreshold = customThreshold;
            }
            builder.WithNoSpeechThreshold(noSpeechThreshold);

            // Bật xác suất decoding để kiểm tra NoSpeechProbability trên từng segment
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

            // Gợi ý initial_prompt cho tiếng Việt để định hướng từ vựng và chuẩn hóa chính tả
            if (lang == "vi" || lang == "auto")
            {
                builder.WithPrompt("Lời bài hát tiếng Việt, xa xăm, mênh mông, da diết, tình ca, điệp khúc, ngàn lời ca, nỗi nhớ, đậm sâu.");
            }

            using var processor = builder.Build();

            _logger.LogInformation("Bắt đầu xử lý nhận dạng giọng nói bằng Whisper.net (NoContext=true, NoSpeechThreshold={Threshold})...", noSpeechThreshold);
            await using var waveStream = File.OpenRead(pcmWavPath);

            var srtBuilder = new StringBuilder();
            int index = 1;
            string? lastSegmentNormalized = null;
            int segmentRepeatCount = 0;

            await foreach (var segment in processor.ProcessAsync(waveStream, cancellationToken))
            {
                var text = segment.Text?.Trim();
                if (string.IsNullOrWhiteSpace(text)) continue;

                _logger.LogInformation("Whisper Segment #{Index} [{Start} --> {End}] (NoSpeechProb={Prob:F2}): '{Text}'",
                    index, segment.Start, segment.End, segment.NoSpeechProbability, text);

                // VAD / No-Speech Filter: chỉ loại bỏ khi xác suất không có giọng nói rất cao và text không có chữ cái hợp lệ
                bool hasLetters = text.Any(char.IsLetter);
                if (segment.NoSpeechProbability > noSpeechThreshold && (!hasLetters || segment.NoSpeechProbability > 0.85f))
                {
                    _logger.LogDebug("VAD Filter: Bỏ qua segment không có tiếng nói (NoSpeechProb={Prob:F2} > {Threshold:F2}): '{Text}'",
                        segment.NoSpeechProbability, noSpeechThreshold, text);
                    continue;
                }

                // Loại bỏ hoàn toàn các mô tả âm thanh môi trường (Birds chirping, Laughter, Music...)
                if (IsSoundEffectOrArtifact(text))
                {
                    _logger.LogDebug("SoundEffect Filter: Bỏ qua segment mô tả âm thanh/rác: '{Text}'", text);
                    continue;
                }

                // Xóa tag âm thanh nội dòng
                text = StripInlineSoundTags(text);
                if (string.IsNullOrWhiteSpace(text))
                {
                    continue;
                }

                // Loại bỏ segment lặp lại liên tiếp >= 4 lần (Whisper hallucination loop)
                var normalized = text.ToLowerInvariant();
                if (normalized.Equals(lastSegmentNormalized, StringComparison.OrdinalIgnoreCase))
                {
                    segmentRepeatCount++;
                    if (segmentRepeatCount >= 3)
                    {
                        _logger.LogWarning("Whisper Hallucination Filter: Bỏ qua segment lặp lại liên tiếp lần thứ {Count}: '{Text}'",
                            segmentRepeatCount + 1, text);
                        continue;
                    }
                }
                else
                {
                    lastSegmentNormalized = normalized;
                    segmentRepeatCount = 0;
                }

                // Xử lý từ lặp lại trong nội bộ segment (vd: "bunny bunny bunny")
                var cleanedText = CleanInSegmentRepetitions(text);
                if (string.IsNullOrWhiteSpace(cleanedText))
                {
                    continue;
                }

                // Viết hoa chữ cái đầu câu cho segment
                cleanedText = CapitalizeSentences(cleanedText);

                srtBuilder.AppendLine(index.ToString());
                srtBuilder.AppendLine($"{FormatSrtTime(segment.Start)} --> {FormatSrtTime(segment.End)}");
                srtBuilder.AppendLine(cleanedText);
                srtBuilder.AppendLine();
                index++;
            }

            var srtContent = srtBuilder.ToString().Trim();
            _logger.LogInformation("Nhận dạng hoàn tất. Tạo thành công {Count} đoạn phụ đề SRT.", index - 1);

            return srtContent;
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
        var srt = await GenerateSrtFromAudioAsync(audioFilePath, language, cancellationToken);
        _logger.LogInformation("=== [Whisper Raw Output SRT] ===\n{Srt}", srt);
        var plainText = SrtToPlainText(srt);
        _logger.LogInformation("=== [Whisper Filtered PlainText Lyrics] (Length: {Length}) ===\n{Lyrics}", plainText.Length, plainText);
        return plainText;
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
        "chúc các bạn nghe nhạc vui vẻ", "cảm ơn các bạn đã theo dõi"
    };

    /// <summary>
    /// Danh sách từ khóa mô tả âm thanh môi trường khi đứng độc lập trọn vẹn trong một dòng (Exact Match)
    /// </summary>
    private static readonly HashSet<string> ExactSoundEffectPhrases = new(StringComparer.OrdinalIgnoreCase)
    {
        "music", "[music]", "(music)", "âm nhạc", "[âm nhạc]", "(âm nhạc)",
        "music playing", "instrumental music", "background music", "soft music",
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

        // 1. Ký hiệu nốt nhạc
        if (trimmed is "♪" or "♫" or "♪♪" or "♫♫" or "♩" or "♬")
        {
            return true;
        }

        // 2. Toàn bộ dòng được bao bọc bởi ngoặc vuông [...] hoặc ngoặc đơn (...)
        if ((trimmed.StartsWith('[') && trimmed.EndsWith(']')) ||
            (trimmed.StartsWith('(') && trimmed.EndsWith(')')))
        {
            return true;
        }

        // 3. Khớp chính xác cụm từ mô tả âm thanh đứng trọn vẹn trong dòng (không lọc nếu từ nằm trong câu hát)
        if (ExactSoundEffectPhrases.Contains(trimmed))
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
    /// Loại bỏ các tag mô tả âm thanh đặt trong ngoặc vuông hoặc ngoặc đơn nội dòng (ví dụ: "Lời bài hát [Music]" -> "Lời bài hát")
    /// </summary>
    public static string StripInlineSoundTags(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        // Xóa [Music], [Applause], (laughter), [birds chirping]...
        var tagRegex = new Regex(@"\[[^\]]*\]|\([^\)]*\)", RegexOptions.Compiled);
        var stripped = tagRegex.Replace(text, string.Empty);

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

            // Thêm dấu câu phù hợp nếu cuối dòng chưa có dấu câu
            if (line.Length > 0 && !char.IsPunctuation(line[^1]))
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

        // 3. Xử lý theo từng dòng: loại bỏ các dòng bị lặp lại liên tục >= 4 lần hoặc mô tả âm thanh rác
        var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
        var filteredLines = new List<string>();
        string? lastLine = null;
        int repeatCount = 0;

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line)) continue;

            // Loại bỏ hoàn toàn mô tả âm thanh môi trường hoặc watermark
            if (IsSoundEffectOrArtifact(line)) continue;

            // Xóa tag âm thanh nội dòng nếu có
            line = StripInlineSoundTags(line);
            if (string.IsNullOrWhiteSpace(line)) continue;

            var normalized = line.ToLowerInvariant();
            if (string.Equals(normalized, lastLine, StringComparison.OrdinalIgnoreCase))
            {
                repeatCount++;
                if (repeatCount >= 4) // Xuất hiện lần thứ 5 trở lên liên tiếp -> bỏ qua
                {
                    continue;
                }
            }
            else
            {
                lastLine = normalized;
                repeatCount = 0;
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
    /// Chuyển đổi bất kỳ file âm thanh nào (MP3, WAV, M4A, OGG...) sang chuẩn 16kHz, 16-bit, mono WAV cho Whisper,
    /// kết hợp bộ lọc dải tần giọng nói (80Hz - 8000Hz) để loại bỏ âm trầm và tiếng ồn nền gây ảo giác.
    /// </summary>
    private async Task ConvertToPcm16kWavAsync(string inputFilePath, string outputWavPath)
    {
        var isWsl = CheckIsWslMode();
        var inputArg = isWsl ? ToWslPath(inputFilePath) : inputFilePath;
        var outputArg = isWsl ? ToWslPath(outputWavPath) : outputWavPath;

        // Lệnh FFmpeg: lọc tần số giọng nói (80Hz - 8000Hz), chuyển về 16000Hz (-ar 16000), 1 kênh mono (-ac 1), mã hóa PCM s16le
        var ffmpegArgs = $"-y -i \"{inputArg}\" -af \"highpass=f=80,lowpass=f=8000\" -ar 16000 -ac 1 -c:a pcm_s16le \"{outputArg}\"";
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

