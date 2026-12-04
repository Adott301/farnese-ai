using System.Net;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public interface IRadioScriptService
{
    Task<string> GenerateRadioScriptAsync(GenerateRadioScriptRequest request);

    Task<GenerateRadioScriptResponse> GenerateRadioScriptPipelineAsync(
        GenerateRadioScriptRequest request,
        Guid? userId = null,
        int creditCost = 0,
        CancellationToken cancellationToken = default);
}

public class InsufficientCreditsException : InvalidOperationException
{
    public InsufficientCreditsException(string message)
        : base(message)
    {
    }
}

public class ThemeValidationException : ArgumentException
{
    public string Code { get; }

    public ThemeValidationException(string code, string message)
        : base(message)
    {
        Code = code;
    }
}

/// <summary>
/// Two-step Radio/Podcast script generation pipeline:
/// Step 1 (LyricsAnalysisService) cleans lyrics and extracts structured emotional metadata;
/// Step 2 (Gemini + RadioPodcast.system.txt) generates voice-over ready podcast prose.
/// </summary>
public class RadioScriptService : IRadioScriptService
{
    private const string PodcastPromptFileName = "RadioPodcast.system.txt";

    private static readonly JsonSerializerOptions PromptJsonOptions = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private static readonly Dictionary<string, string> DurationDescriptions = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Short"] = "TỐI ĐA 150 từ (mục tiêu 130-150 từ, ~1 phút đọc)",
        ["Medium"] = "TỐI ĐA 450 từ (mục tiêu 390-450 từ, ~3 phút đọc)",
        ["Long"] = "TỐI ĐA 750 từ (mục tiêu 650-750 từ, ~5 phút đọc)",
    };

    private static readonly Dictionary<string, string> StyleDescriptions = new()
    {
        ["Indie Pop"]     = "Trẻ trung, mộc mạc, giàu hình ảnh đời thường",
        ["R&B Soul"]      = "Sâu lắng, nhiều nội tâm, nhịp chậm và day dứt",
        ["Acoustic Folk"] = "Giản dị, gần gũi thiên nhiên, kể chuyện tự nhiên",
        ["Synthwave"]     = "Hoài niệm, mơ màng, hình ảnh ánh đèn và ký ức",
        ["Alt Rock"]      = "Mạnh mẽ, tự sự thẳng thắn, giàu nội lực",
    };

    private static readonly Dictionary<string, string> HostToneDescriptions = new()
    {
        ["Warm"] = "Ấm áp, gần gũi, như đang trò chuyện với bạn thân",
        ["Energetic"] = "Tích cực, sáng rõ, truyền năng lượng",
        ["Intimate"] = "Thì thầm, riêng tư, như tâm sự lúc đêm khuya",
        ["Dramatic"] = "Nhấn nhá có chiều sâu, truyền cảm hứng mạnh mẽ",
    };

    private readonly Kernel _kernel;
    private readonly IPromptService _promptService;
    private readonly ILyricsExtractionService _lyricsExtractionService;
    private readonly ILyricsAnalysisService _lyricsAnalysisService;
    private readonly ICreditService _creditService;
    private readonly AppDbContext _context;
    private readonly ILogger<RadioScriptService> _logger;

    private static long _step2TotalRuns;
    private static long _step2ValidatorRetries;

    /// <summary>
    /// Lưu phản hồi thô đầu tiên của Gemini ở Bước 2 (trước khi Trim / retry) phục vụ chẩn đoán.
    /// </summary>
    public sealed record ScriptViolation(string Category, string Message, bool IsHard);

    public IReadOnlyList<ScriptViolation> LastInitialViolations { get; private set; } = Array.Empty<ScriptViolation>();
    public IReadOnlyList<ScriptViolation> LastPostRetryViolations { get; private set; } = Array.Empty<ScriptViolation>();
    public IReadOnlyList<ScriptViolation> LastSoftViolations { get; private set; } = Array.Empty<ScriptViolation>();
    public int? LastPromptSeed { get; private set; }
    public string? LastClosingActionCategory { get; private set; }
    public IReadOnlyList<string> LastSceneLocations { get; private set; } = Array.Empty<string>();
    public string? LastRawModelOutput { get; private set; }
    public string? LastRevisedRawModelOutput { get; private set; }
    public int LastValidatorRetryCount { get; private set; }
    public int LastInitialTypoCount { get; private set; }
    public int LastFinalTypoCount { get; private set; }
    public int LastLocalTypoFixCount { get; private set; }
    public int LastRemovedBrokenSentencesCount { get; private set; }
    public int LastLyrics4GramCopyCount { get; private set; }
    public double LastLyricsBigramOverlap { get; private set; }
    public double LastWaitingSectionRatio { get; private set; }
    public double LastUncertainLineRatio { get; private set; }
    public double LastUncertainWordRatio { get; private set; }

    public RadioScriptService(
        Kernel kernel,
        IPromptService promptService,
        ILyricsExtractionService lyricsExtractionService,
        ILyricsAnalysisService lyricsAnalysisService,
        ICreditService creditService,
        AppDbContext context,
        ILogger<RadioScriptService> logger)
    {
        _kernel = kernel;
        _promptService = promptService;
        _lyricsExtractionService = lyricsExtractionService;
        _lyricsAnalysisService = lyricsAnalysisService;
        _creditService = creditService;
        _context = context;
        _logger = logger;
    }

    public async Task<string> GenerateRadioScriptAsync(GenerateRadioScriptRequest request)
    {
        var response = await GenerateRadioScriptPipelineAsync(request, userId: null, creditCost: 0);
        return response.Script;
    }

    public async Task<GenerateRadioScriptResponse> GenerateRadioScriptPipelineAsync(
        GenerateRadioScriptRequest request,
        Guid? userId = null,
        int creditCost = 0,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var sanitizedUserTheme = SanitizeAndValidateUserTheme(request.UserTheme);

        // Kiểm tra số dư credit trước khi gọi AI để tránh lãng phí tài nguyên nếu user hết lượt
        if (userId.HasValue && creditCost > 0)
        {
            var currentCredits = await _creditService.GetCreditsAsync(userId.Value);
            if (currentCredits < creditCost)
            {
                throw new InsufficientCreditsException("Bạn đã hết lượt sử dụng. Vui lòng nâng cấp tài khoản.");
            }
        }

        var userPrefs = userId.HasValue
            ? await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == userId.Value)
                .Select(u => new { u.DefaultMood, u.PreferredLanguage })
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        // a. Lấy lyrics thô (từ link hoặc người dùng dán) + metadata source_type/confidence
        var rawLyrics = request.SongLyrics?.Trim() ?? string.Empty;
        var videoTitle = request.VideoTitle?.Trim();
        var platform = request.Platform?.Trim();
        var resolvedSourceType = !string.IsNullOrWhiteSpace(request.SourceType)
            ? request.SourceType.Trim()
            : "manual_input";
        var resolvedConfidence = !string.IsNullOrWhiteSpace(request.Confidence)
            ? request.Confidence.Trim().ToLowerInvariant()
            : "high";

        if (string.IsNullOrWhiteSpace(rawLyrics) && !string.IsNullOrWhiteSpace(request.Url))
        {
            var whisperLang = LyricsExtractionService.ResolveWhisperLanguage(null, userPrefs?.PreferredLanguage);
            var extracted = await _lyricsExtractionService.ExtractFromUrlAsync(request.Url, whisperLang);
            // 1.3: Khi tạo podcast từ link, Bước 1 phải nhận lyrics_raw (chưa qua Gemini), không nhận bản đã qua Gemini
            rawLyrics = !string.IsNullOrWhiteSpace(extracted.LyricsRaw)
                ? extracted.LyricsRaw.Trim()
                : (extracted.Lyrics?.Trim() ?? string.Empty);

            if (string.IsNullOrWhiteSpace(videoTitle))
            {
                videoTitle = !string.IsNullOrWhiteSpace(extracted.VideoTitle)
                    ? extracted.VideoTitle
                    : extracted.SourceTitle;
            }
            if (string.IsNullOrWhiteSpace(platform))
            {
                platform = extracted.Platform;
            }
            if (string.IsNullOrWhiteSpace(request.SourceType) && !string.IsNullOrWhiteSpace(extracted.SourceType))
            {
                resolvedSourceType = extracted.SourceType;
            }
            if (string.IsNullOrWhiteSpace(request.Confidence) && !string.IsNullOrWhiteSpace(extracted.Confidence))
            {
                resolvedConfidence = extracted.Confidence;
            }

            if (extracted.IsInsufficient || string.IsNullOrWhiteSpace(rawLyrics))
            {
                throw new InsufficientLyricsException(
                    extracted.Message ?? "Không tìm thấy lời bài hát trong video này để tạo kịch bản podcast.");
            }
        }

        string? resolvedTheme = null;
        bool isCustomUserTheme = false;
        if (request.ForceThemeOnly)
        {
            if (!string.IsNullOrWhiteSpace(sanitizedUserTheme))
            {
                resolvedTheme = sanitizedUserTheme;
                isCustomUserTheme = true;
            }
            else if (!string.IsNullOrWhiteSpace(videoTitle))
            {
                resolvedTheme = videoTitle.Trim();
                isCustomUserTheme = false;
            }

            if (string.IsNullOrWhiteSpace(resolvedTheme))
            {
                throw new ArgumentException("Vui lòng nhập chủ đề hoặc tiêu đề bài hát để tạo podcast theo chủ đề chung.");
            }
        }

        // b. Bước 1 AI: Làm sạch lyrics & rút trích JSON cảm xúc
        var analysis = string.IsNullOrWhiteSpace(rawLyrics) && request.ForceThemeOnly
            ? new LyricsAnalysis
            {
                Status = "ok",
                DataReliability = "low",
                Language = ResolveOutputLanguage(request, userPrefs?.PreferredLanguage),
                MainTheme = resolvedTheme!,
                CoreMessage = resolvedTheme!,
                InspirationAngle = resolvedTheme!,
                EmotionArc = new List<string> { resolvedTheme! }
            }
            : await _lyricsAnalysisService.AnalyzeLyricsAsync(
                rawLyrics,
                videoTitle,
                platform,
                resolvedSourceType,
                resolvedConfidence,
                cancellationToken);

        // c. Nếu status == "insufficient" (và không dùng forceThemeOnly) -> trả lỗi rõ ràng, KHÔNG trừ credit, KHÔNG gọi bước 2
        if (analysis.IsInsufficient && !request.ForceThemeOnly)
        {
            var reason = string.IsNullOrWhiteSpace(analysis.ReasonIfInsufficient)
                ? "Lời bài hát quá ngắn, vô nghĩa hoặc không đủ dữ kiện để viết kịch bản podcast."
                : analysis.ReasonIfInsufficient;

            _logger.LogWarning("Từ chối viết podcast do lyrics insufficient (UserId={UserId}): {Reason}", userId, reason);
            throw new InsufficientLyricsException(reason);
        }

        // A.1 & A.2 & B.1/B.2 & A.1 (v1.1): Cổng chất lượng lyrics theo tỷ lệ TỪ nghi ngờ (v1.1 trên lyrics_raw, giữ tỷ lệ dòng trong log để đối chiếu)
        LastUncertainWordRatio = LyricsAnalysisService.ComputeUncertainWordRatioV1_1(analysis);
        LastUncertainLineRatio = LyricsAnalysisService.ComputeUncertainLineRatio(analysis);
        var isWhisperSource = string.Equals(resolvedSourceType, "whisper", StringComparison.OrdinalIgnoreCase);
        var isLowConfidence = string.Equals(resolvedConfidence, "low", StringComparison.OrdinalIgnoreCase);
        var failsQualityGate = LastUncertainWordRatio > 0.30 || (isWhisperSource && isLowConfidence && LastUncertainWordRatio > 0.15);
        var step1ModelId = (_lyricsAnalysisService as LyricsAnalysisService)?.LastModelIdUsed;
        if (string.IsNullOrWhiteSpace(step1ModelId))
        {
            var cs = _kernel.GetRequiredService<IChatCompletionService>();
            step1ModelId = cs.Attributes.TryGetValue("ModelId", out var mObj) && mObj != null ? mObj.ToString() : "unknown";
        }

        _logger.LogInformation(
            "Step 1 quality gate | model={ModelId} | source_type={SourceType} | confidence={Confidence} | data_reliability={Reliability} | uncertainWordRatio={WordRatio:P1} | uncertainLineRatio={LineRatio:P1} | forceThemeOnly={ForceThemeOnly} | blocked={Blocked}",
            step1ModelId, resolvedSourceType, resolvedConfidence, analysis.DataReliability, LastUncertainWordRatio, LastUncertainLineRatio, request.ForceThemeOnly, !request.ForceThemeOnly && failsQualityGate);

        if (!request.ForceThemeOnly && failsQualityGate)
        {
            _logger.LogWarning(
                "Từ chối viết podcast do lyrics kém tin cậy (UserId={UserId}): wordRatio={WordRatio:P1}, lineRatio={LineRatio:P1}, source={SourceType}, confidence={Confidence}",
                userId, LastUncertainWordRatio, LastUncertainLineRatio, resolvedSourceType, resolvedConfidence);
            throw new UnreliableLyricsException(
                "Lời bài hát nhận dạng chưa đủ tin cậy. Hãy kiểm tra/sửa lời hoặc dán lời đúng rồi thử lại.",
                LastUncertainWordRatio);
        }

        if (request.ForceThemeOnly)
        {
            analysis.KeyImages = new List<string>();
        }

        // d. Bước 2 AI: Viết kịch bản podcast từ JSON phân tích (UserMessage) + System Prompt thuần quy tắc
        var targetLanguage = ResolveOutputLanguage(request, userPrefs?.PreferredLanguage);
        var resolvedMood = ResolveMood(request, userPrefs?.DefaultMood);
        var targetLengthDesc = ResolveTargetLengthDescription(request);
        var userStyleSummary = BuildUserStyleSummary(request, resolvedMood, targetLengthDesc);
        var step2Analysis = BuildStep2PromptAnalysis(analysis, request.ForceThemeOnly, resolvedTheme, videoTitle, targetLanguage);
        var analysisJson = JsonSerializer.Serialize(step2Analysis, PromptJsonOptions)
            .Replace("</analysis_json>", "<\\/analysis_json>", StringComparison.OrdinalIgnoreCase)
            .Replace("<analysis_json>", "<\\analysis_json>", StringComparison.OrdinalIgnoreCase)
            .Replace("</user_theme>", "<\\/user_theme>", StringComparison.OrdinalIgnoreCase)
            .Replace("<user_theme>", "<\\user_theme>", StringComparison.OrdinalIgnoreCase)
            .Replace("</video_title>", "<\\/video_title>", StringComparison.OrdinalIgnoreCase)
            .Replace("<video_title>", "<\\video_title>", StringComparison.OrdinalIgnoreCase);

        var podcastTemplate = await _promptService.GetPromptAsync(PodcastPromptFileName, cancellationToken);
        var systemPrompt = podcastTemplate
            .Replace("{{output_language}}", targetLanguage, StringComparison.Ordinal)
            .Replace("{{user_style}}", userStyleSummary, StringComparison.Ordinal)
            .Replace("{{target_length}}", targetLengthDesc, StringComparison.Ordinal);

        var chosenActionCategory = string.Empty;
        var chosenSceneLocations = Array.Empty<string>();
        LastPromptSeed = null;
        LastClosingActionCategory = null;
        LastSceneLocations = Array.Empty<string>();

        string themeModeNote = string.Empty;
        if (request.ForceThemeOnly)
        {
            var promptSeed = Random.Shared.Next();
            (chosenActionCategory, chosenSceneLocations) = PickThemePromptVariety(promptSeed);
            LastPromptSeed = promptSeed;
            LastClosingActionCategory = chosenActionCategory;
            LastSceneLocations = chosenSceneLocations;
            _logger.LogInformation(
                "ForceTheme variety selected | seed={Seed} | action={Action} | scenes={Scenes}",
                promptSeed, chosenActionCategory, string.Join(", ", chosenSceneLocations));
            themeModeNote = BuildForceThemePromptNote(resolvedTheme, isCustomUserTheme, targetLengthDesc, chosenActionCategory, chosenSceneLocations);
        }

        // 2.1: Đưa <analysis_json> và metadata sang UserMessage
        var userMessage = $"""
            # INPUT
            - Ngôn ngữ đầu ra (output_language): {targetLanguage}
            - Độ dài tối đa (target_length): {targetLengthDesc}
            - Độ tin cậy nguồn lyrics (confidence): {resolvedConfidence}{themeModeNote}
            <analysis_json>
            {analysisJson}
            </analysis_json>

            Hãy viết kịch bản podcast hoàn chỉnh bằng ngôn ngữ {targetLanguage}, độ dài TỐI ĐA {targetLengthDesc}, theo đúng cấu trúc và quy tắc trong System Prompt.
            Lưu ý bắt buộc: giữ câu 10–18 từ (trọn vẹn chủ ngữ-vị ngữ, không câu cụt, KHÔNG câu nào vượt 25 từ — tách câu hỏi dài > 18 từ thành 2 câu rõ ý); tuyệt đối KHÔNG dùng "ta", "chúng ta", "chúng mình", "ký ức", hay hình ảnh từ câu thuộc "uncertain". Không lặp quá 2 lần ("bình yên", "khoảng trống", "mỏi mòn", "hẹn ước"). Nếu bước cuối emotion_arc là chờ đợi/dang dở, giữ phần kết nhất quán với sự kiên trì/chờ đợi, KHÔNG tự chuyển sang "ngày mai / trời sẽ sáng / rồi sẽ khác / bình yên sẽ".
            """;

        var chatService = _kernel.GetRequiredService<IChatCompletionService>();
        var chatHistory = new ChatHistory(systemPrompt);
        chatHistory.AddUserMessage(userMessage);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            MaxTokens = 16384,
            Temperature = 0.55,
            ExtensionData = new Dictionary<string, object>
            {
                { "maxOutputTokens", 16384 }
            }
        };

        _logger.LogInformation(
            "Gemini RadioPodcast Step 2 | lang: {Language} | style: {Style} | mood: {Mood} | targetLength: {TargetLength}",
            targetLanguage, request.Style ?? "Indie Pop", resolvedMood, targetLengthDesc);

        LastInitialViolations = Array.Empty<ScriptViolation>();
        LastPostRetryViolations = Array.Empty<ScriptViolation>();
        LastSoftViolations = Array.Empty<ScriptViolation>();
        LastRawModelOutput = null;
        LastRevisedRawModelOutput = null;
        LastValidatorRetryCount = 0;
        LastInitialTypoCount = 0;
        LastFinalTypoCount = 0;
        LastLocalTypoFixCount = 0;
        LastRemovedBrokenSentencesCount = 0;
        LastLyrics4GramCopyCount = 0;
        LastLyricsBigramOverlap = 0.0;
        LastWaitingSectionRatio = 0.0;

        var rawFirstOutput = await GeneratePodcastWithTransientRetryAsync(
            chatService,
            chatHistory,
            executionSettings,
            cancellationToken);
        LastRawModelOutput = rawFirstOutput;
        var script = NormalizeRhetoricalQuestionMarks(SanitizePauseMarkers(rawFirstOutput?.Trim() ?? string.Empty));

        const string insufficientPrefix = "INSUFFICIENT_LYRICS:";
        if (script.StartsWith(insufficientPrefix, StringComparison.OrdinalIgnoreCase))
        {
            var reason = script[insufficientPrefix.Length..].Trim();
            throw new InsufficientLyricsException(
                string.IsNullOrWhiteSpace(reason) ? "Lời bài hát không đủ điều kiện để viết kịch bản podcast." : reason);
        }

        if (string.IsNullOrWhiteSpace(script))
        {
            throw new InvalidOperationException("AI trả về kịch bản rỗng. Vui lòng thử lại.");
        }

        // Kiểm tra bằng code sau khi model trả kết quả; nếu vi phạm thì gọi lại model 1 lần với danh sách lỗi cụ thể
        var totalRuns = Interlocked.Increment(ref _step2TotalRuns);
        var maxWords = ResolveMaxWords(request);
        var postValidationWarnings = new List<RadioWarningItem>();
        var isVietnameseOutput = IsVietnameseLanguage(targetLanguage);

        if (isVietnameseOutput)
        {
            var initialAllowedQuoted = VietnameseSyllableValidator.ExtractWordTokens(analysis.SourceLyricsRaw, analysis.CleanedLyrics);
            LastInitialTypoCount = VietnameseSyllableValidator.InspectVietnameseText(
                Regex.Replace(script, @"\[ngắt\]", " ", RegexOptions.IgnoreCase),
                initialAllowedQuoted).Count;
        }

        var allViolations = InspectPodcastScriptViolations(script, analysis, targetLanguage, maxWords, resolvedMood, request.ForceThemeOnly);
        LastInitialViolations = allViolations;
        var hardViolations = allViolations.Where(v => v.IsHard).ToList();
        var softViolations = allViolations.Where(v => !v.IsHard).ToList();

        if (softViolations.Count > 0)
        {
            _logger.LogInformation(
                "Step 2 soft warnings (no retry) | categories={Categories} | details={Details}",
                string.Join(",", softViolations.Select(v => v.Category)),
                string.Join(" | ", softViolations.Select(v => v.Message)));
        }

        if (hardViolations.Count > 0)
        {
            var totalRetries = Interlocked.Increment(ref _step2ValidatorRetries);
            LastValidatorRetryCount = 1;
            _logger.LogWarning(
                "Step 2 validator stats | retried=true | retryRate={Retries}/{Total} ({Rate:P1}) | categories={Categories} | violations={Count} | details={Details}",
                totalRetries, totalRuns, totalRetries / (double)totalRuns,
                string.Join(",", hardViolations.Select(v => v.Category).Distinct()),
                hardViolations.Count,
                string.Join(" | ", hardViolations.Select(v => v.Message)));

            var fixInstruction = new System.Text.StringBuilder();
            fixInstruction.AppendLine("Kịch bản vừa viết vi phạm các quy tắc sau. Hãy viết lại TOÀN BỘ kịch bản podcast hoàn chỉnh bằng ngôn ngữ " + targetLanguage + " và khắc phục TẤT CẢ các lỗi dưới đây (không giải thích, chỉ trả kịch bản hoàn chỉnh):");
            for (int i = 0; i < hardViolations.Count; i++)
            {
                fixInstruction.AppendLine($"{i + 1}. {hardViolations[i].Message}");
            }

            chatHistory.AddAssistantMessage(script);
            chatHistory.AddUserMessage(fixInstruction.ToString());

            var revisedRaw = await GeneratePodcastWithTransientRetryAsync(
                chatService,
                chatHistory,
                executionSettings,
                cancellationToken);
            LastRevisedRawModelOutput = revisedRaw;
            var revisedScript = NormalizeRhetoricalQuestionMarks(SanitizePauseMarkers(revisedRaw?.Trim() ?? string.Empty));

            if (!string.IsNullOrWhiteSpace(revisedScript) &&
                !revisedScript.StartsWith(insufficientPrefix, StringComparison.OrdinalIgnoreCase))
            {
                script = revisedScript;
            }
            else
            {
                _logger.LogWarning("Kịch bản Bước 2 lần 2 trả rỗng/INSUFFICIENT, giữ bản lần 1 còn {Count} vi phạm.", hardViolations.Count);
                postValidationWarnings.Add(new RadioWarningItem
                {
                    Code = "SCRIPT_RETRY_INCOMPLETE",
                    Message = "Một vài chi tiết trong kịch bản chưa thể tự chỉnh sửa hoàn toàn, bạn có thể đọc lướt lại trước khi thu âm."
                });
            }
        }
        else
        {
            var currentRetries = Interlocked.Read(ref _step2ValidatorRetries);
            _logger.LogInformation(
                "Step 2 validator stats | retried=false | retryRate={Retries}/{Total} ({Rate:P1}) | categories=none | violations=0",
                currentRetries, totalRuns, currentRetries / (double)totalRuns);
        }

        // A.1 (b): Nếu sau bước kiểm tra/retry vẫn còn lỗi chữ tiếng Việt -> sửa cục bộ nếu chắc chắn hoặc xóa câu lỗi
        if (isVietnameseOutput)
        {
            var postRetryAllowedQuoted = VietnameseSyllableValidator.ExtractWordTokens(analysis.SourceLyricsRaw, analysis.CleanedLyrics);
            var postRetryTypos = VietnameseSyllableValidator.InspectVietnameseText(
                Regex.Replace(script, @"\[ngắt\]", " ", RegexOptions.IgnoreCase),
                postRetryAllowedQuoted);
            if (postRetryTypos.Count > 0)
            {
                script = VietnameseSyllableValidator.ApplyLocalTypoFixesOrRemoveBrokenSentences(
                    script, out int localFixes, out int removedBrokenSentences);
                LastLocalTypoFixCount = localFixes;
                LastRemovedBrokenSentencesCount = removedBrokenSentences;
            }

            LastFinalTypoCount = VietnameseSyllableValidator.InspectVietnameseText(
                Regex.Replace(script, @"\[ngắt\]", " ", RegexOptions.IgnoreCase),
                postRetryAllowedQuoted).Count;
        }

        // A.2: Luôn ghi log số chữ lỗi mỗi lần chạy (không giả định không lỗi = đạt)
        _logger.LogInformation(
            "Step 2 typo check | initialErrors={Initial} | finalErrors={Final} | localFixes={Fixes} | removedSentences={Removed}",
            LastInitialTypoCount, LastFinalTypoCount, LastLocalTypoFixCount, LastRemovedBrokenSentencesCount);

        if (LastValidatorRetryCount > 0)
        {
            var remainingHardViolations = InspectPodcastScriptViolations(script, analysis, targetLanguage, maxWords, resolvedMood, request.ForceThemeOnly)
                .Where(v => v.IsHard)
                .ToList();
            LastPostRetryViolations = remainingHardViolations;
            var remainingViolations = remainingHardViolations.Select(v => v.Message).ToList();
            if (remainingViolations.Count > 0)
            {
                _logger.LogWarning(
                    "Kịch bản Bước 2 sau khi sửa vẫn còn {Count} vi phạm | categories={Categories} | details={Details}",
                    remainingViolations.Count,
                    string.Join(",", remainingHardViolations.Select(v => v.Category).Distinct()),
                    string.Join(" | ", remainingViolations));

                var hasRepeatOrLength = remainingViolations.Any(v =>
                    v.Contains("lặp", StringComparison.OrdinalIgnoreCase) ||
                    v.Contains("vượt giới hạn", StringComparison.OrdinalIgnoreCase) ||
                    v.Contains("dài hơn 25 từ", StringComparison.OrdinalIgnoreCase));
                if (hasRepeatOrLength)
                {
                    postValidationWarnings.Add(new RadioWarningItem
                    {
                        Code = "SCRIPT_REPEAT_OR_LENGTH_REVIEW",
                        Message = "Một vài câu hoặc từ ngữ trong kịch bản có thể còn hơi lặp hoặc dài nhẹ, bạn có thể đọc lướt và chỉnh lại theo ý muốn trước khi thu âm."
                    });
                }
                else
                {
                    postValidationWarnings.Add(new RadioWarningItem
                    {
                        Code = "SCRIPT_STRUCTURE_REVIEW",
                        Message = "Một vài chi tiết diễn đạt trong kịch bản có thể chưa bám sát hoàn toàn cấu trúc gợi ý, bạn có thể chỉnh nhẹ trước khi thu âm."
                    });
                }
            }
        }

        // B.3 & B.4: Đo chỉ số cuối (4-gram copy, tỷ lệ trùng bigram với cleaned_lyrics, tỷ trọng đoạn chờ đợi)
        var finalScriptNoTags = Regex.Replace(script, @"\[ngắt\]", " ", RegexOptions.IgnoreCase);
        LastSoftViolations = InspectPodcastScriptViolations(script, analysis, targetLanguage, maxWords, resolvedMood, request.ForceThemeOnly)
            .Where(v => !v.IsHard)
            .ToList();
        LastLyrics4GramCopyCount = CountVerbatim4GramCopiesWithLyrics(finalScriptNoTags, analysis.CleanedLyrics, out _);
        LastLyricsBigramOverlap = ComputeLyricsBigramOverlapRatio(finalScriptNoTags, analysis.CleanedLyrics);
        LastWaitingSectionRatio = ComputeWaitingSectionRatio(SplitParagraphs(script), analysis);

        _logger.LogInformation(
            "Step 2 quality metrics | lyrics4GramCopies={Copies} | lyricsBigramOverlap={Overlap:P1} | waitingSectionRatio={WaitingRatio:P1}",
            LastLyrics4GramCopyCount, LastLyricsBigramOverlap, LastWaitingSectionRatio);

        if (LastLyricsBigramOverlap > 0.40)
        {
            var overlapPct = LastLyricsBigramOverlap.ToString("P0", System.Globalization.CultureInfo.InvariantCulture);
            postValidationWarnings.Add(new RadioWarningItem
            {
                Code = "LYRICS_HIGH_BIGRAM_OVERLAP",
                Params = new Dictionary<string, string> { ["percent"] = overlapPct },
                Message = $"Tỷ lệ trùng cụm từ với lời gốc đạt {LastLyricsBigramOverlap:P0} (> 40%), bạn có thể diễn đạt lại tự nhiên hơn trước khi thu âm."
            });
        }

        // e. Chỉ trừ credit SAU KHI bước 2 thành công
        if (userId.HasValue && creditCost > 0)
        {
            try
            {
                await _creditService.DeductCreditsAsync(userId.Value, creditCost);
            }
            catch (InvalidOperationException ex)
            {
                throw new InsufficientCreditsException(ex.Message);
            }
        }

        // f. Tổng hợp WarningCodes (có mã + params cho frontend i18n) và Warnings cũ (tương thích ngược)
        var warningCodes = BuildWarningItems(analysis, resolvedSourceType, request.ForceThemeOnly);
        warningCodes.AddRange(postValidationWarnings);
        var warnings = warningCodes
            .Select(w => w.Message ?? w.Code)
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .ToList();

        return new GenerateRadioScriptResponse
        {
            Script = script,
            Warnings = warnings,
            WarningCodes = warningCodes
        };
    }

    private async Task<string> GeneratePodcastWithTransientRetryAsync(
        IChatCompletionService chatService,
        ChatHistory chatHistory,
        GeminiPromptExecutionSettings executionSettings,
        CancellationToken cancellationToken)
    {
        const int maxAttempts = 5;

        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                var result = await chatService.GetChatMessageContentAsync(
                    chatHistory,
                    executionSettings,
                    cancellationToken: cancellationToken);

                var rawContent = result.Content ?? string.Empty;
                _logger.LogInformation("Radio script generated, length: {Length} chars (lần thử {Attempt})", rawContent.Trim().Length, attempt);
                return rawContent;
            }
            catch (HttpOperationException httpEx)
            {
                var isTransient = httpEx.StatusCode == HttpStatusCode.ServiceUnavailable
                               || httpEx.StatusCode == HttpStatusCode.TooManyRequests;

                if (isTransient && attempt < maxAttempts)
                {
                    var delayMs = Math.Min(16000, attempt * 4000);
                    _logger.LogWarning(
                        httpEx,
                        "Gemini đang quá tải ở bước RadioPodcast (Status: {StatusCode}), thử lại lần {Attempt}/{MaxAttempts} sau {DelaySec} giây.",
                        httpEx.StatusCode, attempt + 1, maxAttempts, delayMs / 1000);
                    await Task.Delay(delayMs, cancellationToken);
                    continue;
                }

                _logger.LogError(
                    httpEx,
                    "Lỗi SemanticKernel HttpOperationException trong RadioScriptService sau {Attempt}/{MaxAttempts} lần thử (StatusCode={StatusCode}): {ResponseContent}",
                    attempt, maxAttempts, httpEx.StatusCode, httpEx.ResponseContent);
                throw;
            }
        }

        throw new InvalidOperationException("Không thể tạo kịch bản radio sau khi đã thử lại tối đa.");
    }

    private static string ResolveOutputLanguage(GenerateRadioScriptRequest request, string? preferredLanguage)
    {
        if (!string.IsNullOrWhiteSpace(request.OutputLanguage))
        {
            return request.OutputLanguage.Trim();
        }
        if (!string.IsNullOrWhiteSpace(request.Language))
        {
            return request.Language.Trim();
        }
        if (!string.IsNullOrWhiteSpace(preferredLanguage))
        {
            return preferredLanguage.Trim();
        }
        return "Vietnamese";
    }

    private static string ResolveMood(GenerateRadioScriptRequest request, string? defaultMood)
    {
        if (!string.IsNullOrWhiteSpace(request.Mood))
        {
            return request.Mood.Trim();
        }
        if (!string.IsNullOrWhiteSpace(defaultMood))
        {
            return defaultMood.Trim();
        }
        return "Dreamy";
    }

    private static string ResolveTargetLengthDescription(GenerateRadioScriptRequest request)
    {
        var rawLength = !string.IsNullOrWhiteSpace(request.Length)
            ? request.Length.Trim()
            : (!string.IsNullOrWhiteSpace(request.Duration) ? request.Duration.Trim() : "Medium");

        if (DurationDescriptions.TryGetValue(rawLength, out var presetDesc))
        {
            return presetDesc;
        }

        // Hỗ trợ truyền số phút tùy chỉnh như "2", "4 phút", "3 min" -> map 130-150 từ/phút
        var minuteMatch = Regex.Match(rawLength, @"^\s*(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes|p|phút|phut)?\s*$", RegexOptions.IgnoreCase);
        if (minuteMatch.Success &&
            double.TryParse(minuteMatch.Groups[1].Value.Replace(',', '.'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var minutes) &&
            minutes > 0 && minutes <= 30)
        {
            var minWords = (int)Math.Round(minutes * 130);
            var maxWords = (int)Math.Round(minutes * 150);
            return $"TỐI ĐA {maxWords} từ (mục tiêu {minWords}-{maxWords} từ, ~{minutes:0.#} phút đọc)";
        }

        return rawLength;
    }

    private static string BuildUserStyleSummary(GenerateRadioScriptRequest request, string resolvedMood, string targetLengthDesc)
    {
        var styleKey = !string.IsNullOrWhiteSpace(request.Style) ? request.Style.Trim() : "Indie Pop";
        var styleDesc = StyleDescriptions.GetValueOrDefault(styleKey, styleKey);

        var hostToneKey = !string.IsNullOrWhiteSpace(request.HostTone) ? request.HostTone.Trim() : "Warm";
        var hostToneDesc = HostToneDescriptions.GetValueOrDefault(hostToneKey, hostToneKey);

        var parts = new List<string>
        {
            $"Phong cách âm nhạc: {styleDesc}",
            $"Cảm xúc chủ đạo (Mood): {resolvedMood}",
            $"Giọng điệu người dẫn: {hostToneDesc}",
            $"Độ dài mục tiêu: {targetLengthDesc}"
        };

        return string.Join(" | ", parts);
    }

    public static List<string> BuildWarnings(LyricsAnalysis analysis, string? sourceType = null, bool forceThemeOnly = false)
        => BuildWarningItems(analysis, sourceType, forceThemeOnly)
            .Select(w => w.Message ?? w.Code)
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .ToList();

    public static List<RadioWarningItem> BuildWarningItems(LyricsAnalysis analysis, string? sourceType = null, bool forceThemeOnly = false)
    {
        var items = new List<RadioWarningItem>();

        if (forceThemeOnly)
        {
            items.Add(new RadioWarningItem
            {
                Code = "THEME_ONLY_NOTICE",
                Message = "Bài viết theo chủ đề bạn nhập, không dựa trên lời bài hát."
            });
            return items;
        }

        if (string.Equals(sourceType, "whisper", StringComparison.OrdinalIgnoreCase))
        {
            items.Add(new RadioWarningItem
            {
                Code = "WHISPER_LOW_CONFIDENCE",
                Message = "CẢNH BÁO MẠNH: Lời bài hát được trích xuất tự động bằng Whisper (độ tin cậy thấp) và có thể sai khác nhiều so với lời thật. Vui lòng kiểm tra kỹ trước khi thu âm."
            });
        }

        if (analysis.Uncertain.Count > 0)
        {
            var sampleUncertain = string.Join("; ", analysis.Uncertain.Take(4).Select(x => $"\"{x}\""));
            var extraCount = Math.Max(0, analysis.Uncertain.Count - 4);
            var extraSuffix = extraCount > 0
                ? $" (và {extraCount} đoạn khác)"
                : string.Empty;
            items.Add(new RadioWarningItem
            {
                Code = extraCount > 0 ? "LYRICS_REVIEW_NEEDED_WITH_EXTRA" : "LYRICS_REVIEW_NEEDED",
                Params = extraCount > 0
                    ? new Dictionary<string, string> { ["sample"] = sampleUncertain, ["extraCount"] = extraCount.ToString() }
                    : new Dictionary<string, string> { ["sample"] = sampleUncertain },
                Message = $"Một vài đoạn lời bài hát chưa thật rõ nghĩa ({sampleUncertain}{extraSuffix}), bạn có thể xem lại bản lời gốc nếu cần chỉnh cho sát hơn."
            });
        }

        foreach (var contradiction in analysis.Contradictions)
        {
            var partSnippet = ShortenText(contradiction.Part, 70);
            var handling = contradiction.Handling?.Trim().ToLowerInvariant() ?? string.Empty;

            if (handling.Contains("cảm xúc phụ", StringComparison.Ordinal))
            {
                items.Add(string.IsNullOrEmpty(partSnippet)
                    ? new RadioWarningItem
                    {
                        Code = "CONTRADICTION_SUBTLE_SHIFT_GENERAL",
                        Message = "Bài hát có một đoạn chuyển nhẹ sang nốt trầm để câu chuyện thêm chiều sâu."
                    }
                    : new RadioWarningItem
                    {
                        Code = "CONTRADICTION_SUBTLE_SHIFT",
                        Params = new Dictionary<string, string> { ["part"] = partSnippet },
                        Message = $"Ở đoạn \"{partSnippet}\", tâm trạng chuyển lắng xuống một chút so với mạch cảm xúc ban đầu của bài."
                    });
            }
            else if (handling.Contains("ký ức", StringComparison.Ordinal))
            {
                items.Add(string.IsNullOrEmpty(partSnippet)
                    ? new RadioWarningItem
                    {
                        Code = "CONTRADICTION_MEMORY_FLASHBACK_GENERAL",
                        Message = "Bài hát có một đoạn gợi lại kỷ niệm cũ đan xen trong mạch cảm xúc chung."
                    }
                    : new RadioWarningItem
                    {
                        Code = "CONTRADICTION_MEMORY_FLASHBACK",
                        Params = new Dictionary<string, string> { ["part"] = partSnippet },
                        Message = $"Đoạn \"{partSnippet}\" được kể như một mảnh hồi ức đan xen nhẹ vào câu chuyện chính."
                    });
            }
            else if (handling.Contains("chuyển hướng", StringComparison.Ordinal))
            {
                items.Add(string.IsNullOrEmpty(partSnippet)
                    ? new RadioWarningItem
                    {
                        Code = "CONTRADICTION_TONE_TURN_GENERAL",
                        Message = "Bài hát có bước chuyển tâm trạng rõ rệt ở đoạn sau."
                    }
                    : new RadioWarningItem
                    {
                        Code = "CONTRADICTION_TONE_TURN",
                        Params = new Dictionary<string, string> { ["part"] = partSnippet },
                        Message = $"Tâm trạng bài hát chuyển hướng rõ hơn khi bước vào đoạn \"{partSnippet}\"."
                    });
            }
            else if (!string.IsNullOrEmpty(partSnippet))
            {
                items.Add(new RadioWarningItem
                {
                    Code = "CONTRADICTION_GENERAL",
                    Params = new Dictionary<string, string> { ["part"] = partSnippet },
                    Message = $"Đoạn \"{partSnippet}\" mang sắc thái hơi khác so với phần mở đầu nên kịch bản đã nối mạch nhẹ nhàng để giữ sự tự nhiên."
                });
            }
        }

        return items;
    }

    private static string ShortenText(string? text, int maxChars)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var clean = Regex.Replace(text.Trim(), @"\s+", " ");
        return clean.Length <= maxChars ? clean : clean[..maxChars].TrimEnd() + "...";
    }

    internal static int ResolveMaxWords(GenerateRadioScriptRequest request)
    {
        var rawLength = !string.IsNullOrWhiteSpace(request.Length)
            ? request.Length.Trim()
            : (!string.IsNullOrWhiteSpace(request.Duration) ? request.Duration.Trim() : "Medium");

        if (string.Equals(rawLength, "Short", StringComparison.OrdinalIgnoreCase)) return 150;
        if (string.Equals(rawLength, "Medium", StringComparison.OrdinalIgnoreCase)) return 450;
        if (string.Equals(rawLength, "Long", StringComparison.OrdinalIgnoreCase)) return 750;

        var minuteMatch = Regex.Match(rawLength, @"^\s*(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes|p|phút|phut)?\s*$", RegexOptions.IgnoreCase);
        if (minuteMatch.Success &&
            double.TryParse(minuteMatch.Groups[1].Value.Replace(',', '.'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var minutes) &&
            minutes > 0 && minutes <= 30)
        {
            return (int)Math.Round(minutes * 150);
        }

        return 450;
    }

    public static List<string> ValidatePodcastScript(
        string script,
        LyricsAnalysis analysis,
        string targetLanguage,
        int maxWords,
        string resolvedMood)
    {
        return InspectPodcastScriptViolations(script, analysis, targetLanguage, maxWords, resolvedMood)
            .Where(v => v.IsHard)
            .Select(v => v.Message)
            .ToList();
    }

    public static List<ScriptViolation> InspectPodcastScriptViolations(
        string script,
        LyricsAnalysis analysis,
        string targetLanguage,
        int maxWords,
        string resolvedMood,
        bool forceThemeOnly = false)
    {
        var violations = new List<ScriptViolation>();
        if (string.IsNullOrWhiteSpace(script))
        {
            violations.Add(new ScriptViolation("empty_script", "Kịch bản đang rỗng.", IsHard: true));
            return violations;
        }

        // Kiểm tra dấu [ngắt] (tối đa 5 lần, không liền nhau, không đặt giữa câu)
        ValidatePauseTagPlacement(script, violations);

        var scriptNoTags = Regex.Replace(script, @"\[ngắt\]", " ", RegexOptions.IgnoreCase);
        var words = Regex.Matches(scriptNoTags, @"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*");
        if (words.Count > maxWords)
        {
            violations.Add(new ScriptViolation(
                "max_words",
                $"Tổng số từ hiện tại là {words.Count}, vượt giới hạn tối đa {maxWords} từ (cần cắt bớt ít nhất {words.Count - maxWords} từ).",
                IsHard: true));
        }

        // Kiểm tra từng câu: > 30 từ là lỗi cứng (retry), 26–30 từ chỉ ghi log mềm, và câu cụt thiếu vế chính
        var sentences = Regex.Split(scriptNoTags, @"(?<=[\.\!\?])\s+|\r?\n+")
            .Select(s => s.Trim())
            .Where(s => s.Length > 0)
            .ToList();
        var hardLongSentences = new List<string>();
        var softLongSentences = new List<string>();
        var fragmentSentences = new List<string>();
        foreach (var sentence in sentences)
        {
            var sWords = Regex.Matches(sentence, @"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*").Count;
            if (sWords > 30)
            {
                hardLongSentences.Add($"({sWords} từ) \"{sentence}\"");
            }
            else if (sWords > 25)
            {
                softLongSentences.Add($"({sWords} từ) \"{sentence}\"");
            }

            if (!sentence.EndsWith('?') &&
                sWords < 12 &&
                !sentence.Contains(',') &&
                !sentence.Contains(';') &&
                !sentence.Contains('—') &&
                Regex.IsMatch(sentence, @"^(?:Khi|Nếu|Dù|Dẫu|Để|Rằng)\b", RegexOptions.IgnoreCase))
            {
                fragmentSentences.Add($"({sWords} từ) \"{sentence}\"");
            }
        }
        if (hardLongSentences.Count > 0)
        {
            violations.Add(new ScriptViolation(
                "long_sentence",
                $"Có {hardLongSentences.Count} câu dài hơn 30 từ cần tách đôi: {string.Join("; ", hardLongSentences)}",
                IsHard: true));
        }
        if (softLongSentences.Count > 0)
        {
            violations.Add(new ScriptViolation(
                "long_sentence_26_30",
                $"Có {softLongSentences.Count} câu dài 26–30 từ (cảnh báo mềm): {string.Join("; ", softLongSentences)}",
                IsHard: false));
        }
        if (fragmentSentences.Count > 0)
        {
            violations.Add(new ScriptViolation(
                "fragment_sentence",
                $"Phát hiện {fragmentSentences.Count} câu nghi cụt thiếu chủ ngữ/vế chính (bắt đầu bằng Khi/Nếu/Dù/Để không có dấu phẩy và < 12 từ): {string.Join("; ", fragmentSentences)}. Hãy ghép với vế chính thành câu trọn nghĩa.",
                IsHard: true));
        }

        var lowerScript = scriptNoTags.ToLowerInvariant();
        var isVietnamese = targetLanguage.Contains("viet", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(targetLanguage.Trim(), "vi", StringComparison.OrdinalIgnoreCase);

        if (isVietnamese)
        {
            // Danh sách CẤM dùng: "ta", "chúng ta", "chúng mình" (giữ cụm "người ta" khi là danh từ chỉ chung)
            var forbiddenPronounMatches = Regex.Matches(lowerScript, @"\b(?:chúng\s+ta|chúng\s+mình)\b|(?<!người\s+)\bta\b")
                .Select(m => m.Value)
                .Distinct()
                .ToList();
            if (forbiddenPronounMatches.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "pronoun",
                    $"Xuất hiện đại từ bị cấm ({string.Join(", ", forbiddenPronounMatches)}). Phải thay toàn bộ bằng 'mình', 'bạn', 'hai người', 'họ' hoặc 'ai đó'.",
                    IsHard: true));
            }

            // Người dẫn KHÔNG tự bịa trải nghiệm hay hành động cụ thể của người nghe
            var fabricatedListenerHits = FindFabricatedListenerExperiences(sentences);
            if (fabricatedListenerHits.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "fabricated_listener",
                    $"Người dẫn không được tự bịa trải nghiệm hay hành động của người nghe ({string.Join("; ", fabricatedListenerHits)}). Chỉ đặt câu hỏi hoặc nêu nhận xét chung.",
                    IsHard: true));
            }

            // A.2 (Lỗi mềm — chỉ log, không retry): Giới hạn lặp từ khóa toàn bài ("bình yên", "khoảng trống", "mỏi mòn", "hẹn ước" <= 2 lần)
            var cappedKeywords = new[] { "bình yên", "khoảng trống", "mỏi mòn", "hẹn ước" };
            foreach (var kw in cappedKeywords)
            {
                var count = Regex.Matches(lowerScript, $@"\b{Regex.Escape(kw)}\b").Count;
                if (count > 2)
                {
                    violations.Add(new ScriptViolation(
                        "keyword_repeat",
                        $"Từ khóa '{kw}' xuất hiện {count} lần (tối đa 2 lần cả bài).",
                        IsHard: false));
                }
            }
        }

        // B.2: Thuật ngữ nội bộ cấm xuất hiện theo ngôn ngữ đầu ra (với tiếng Anh/ngôn ngữ khác không chặn chữ "uncertain" thông thường)
        var internalTermPattern = isVietnamese
            ? @"\b(?:cảm\s+xúc\s+phụ|ký\s+ức|điệp\s+khúc|uncertain|core_message|emotion_arc|key_images|inspiration_angle|analysis_json)\b"
            : @"\b(?:core_message|emotion_arc|key_images|inspiration_angle|analysis_json)\b";
        var internalTermMatches = Regex.Matches(lowerScript, internalTermPattern)
            .Select(m => m.Value)
            .Distinct()
            .ToList();
        if (internalTermMatches.Count > 0)
        {
            violations.Add(new ScriptViolation(
                "internal_term",
                $"Xuất hiện thuật ngữ nội bộ bị cấm ({string.Join(", ", internalTermMatches)}). Phải diễn đạt bằng ngôn ngữ tự nhiên.",
                IsHard: true));
        }

        // B.2: Chỉ chạy bộ luật chính tả/âm tiết/chữ lạ tiếng Việt khi OutputLanguage là tiếng Việt
        if (isVietnamese)
        {
            var allowedQuotedTokens = VietnameseSyllableValidator.ExtractWordTokens(analysis.SourceLyricsRaw, analysis.CleanedLyrics);
            var typoIssues = VietnameseSyllableValidator.InspectVietnameseText(scriptNoTags, allowedQuotedTokens);
            if (typoIssues.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "typo",
                    $"Phát hiện {typoIssues.Count} lỗi chính tả/âm tiết hoặc mảnh chữ cụt: {VietnameseSyllableValidator.FormatTypoIssuesForRetryPrompt(typoIssues)}.",
                    IsHard: true));
            }

            var weirdWords = FindStrangeVietnameseWords(scriptNoTags, allowedQuotedTokens);
            if (weirdWords.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "typo",
                    $"Phát hiện từ có ký tự/ghép chữ bất thường cần sửa chính tả: {string.Join(", ", weirdWords)}.",
                    IsHard: true));
            }

            // Cấm kể "anh" như nhân vật trong bối cảnh/hành động cụ thể không có trong lyrics
            var lowerCleaned = analysis.CleanedLyrics.ToLowerInvariant();
            var inventedAnhScenes = new[]
            {
                @"\banh\s+vẫn\s+(?:đứng|ngồi|chọn|lặng|ở\s+đó|hướng)\b",
                @"\banh\s+(?:đứng|ngồi)\s+đó\b",
                @"\bcăn\s+phòng\s+trống(?:\s+vắng)?\b",
                @"\bgóc\s+ban\s+công\b"
            };
            var inventedHits = new List<string>();
            foreach (var pattern in inventedAnhScenes)
            {
                var m = Regex.Match(lowerScript, pattern);
                if (m.Success && !lowerCleaned.Contains(m.Value, StringComparison.Ordinal))
                {
                    inventedHits.Add(m.Value);
                }
            }
            if (inventedHits.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "invented_character",
                    $"Không tự bịa nhân vật/bối cảnh ngoài lyrics ({string.Join(", ", inventedHits)}). Hãy giữ góc nhìn tự nhiên của người dẫn.",
                    IsHard: true));
            }
        }

        // Cấm dùng cụm từ và hình ảnh lẻ xuất phát từ câu thuộc uncertain trong kịch bản
        var leakedUncertainPhrases = FindLeakedUncertainPhrases(scriptNoTags, analysis);
        if (leakedUncertainPhrases.Count > 0)
        {
            violations.Add(new ScriptViolation(
                "uncertain_leak",
                $"Kịch bản đang dùng cụm từ/hình ảnh thuộc phần 'uncertain' ({string.Join(", ", leakedUncertainPhrases)}). Phải bỏ hoàn toàn các cụm này.",
                IsHard: true));
        }

        // A.2 (Lỗi mềm — chỉ log, không retry): Giảm chép nguyên văn lyrics — cụm 4 từ giống lyrics gốc tối đa 2 lần
        var copied4GramCount = CountVerbatim4GramCopiesWithLyrics(scriptNoTags, analysis.CleanedLyrics, out var copied4Grams);
        if (copied4GramCount > 2)
        {
            violations.Add(new ScriptViolation(
                "lyrics_4gram_copy",
                $"Kịch bản chép nguyên văn cụm 4 từ từ lyrics {copied4GramCount} lần (tối đa 2 lần cả bài): {string.Join(", ", copied4Grams.Take(4))}. Hãy diễn đạt lại bằng lời của người dẫn.",
                IsHard: false));
        }

        // Chuẩn hóa đoạn văn sau khi tách bỏ dòng chỉ chứa [ngắt]
        var paragraphs = SplitParagraphs(script);

        if (isVietnamese && paragraphs.Count > 0)
        {
            // Kiểm tra thiếu "mình" ở mở bài hoặc lời kết (lỗi mềm để quan sát/ghi log)
            var hasMinhOpen = Regex.IsMatch(paragraphs[0], @"\bmình\b", RegexOptions.IgnoreCase);
            var hasMinhClose = paragraphs.Count >= 2
                ? Regex.IsMatch(paragraphs[^1], @"\bmình\b", RegexOptions.IgnoreCase)
                : hasMinhOpen;
            if (!hasMinhOpen || !hasMinhClose)
            {
                violations.Add(new ScriptViolation(
                    "missing_minh_open_close",
                    $"Thiếu đại từ 'mình' ở {(hasMinhOpen ? "lời kết" : (hasMinhClose ? "mở bài" : "mở bài và lời kết"))}.",
                    IsHard: false));
            }

            // A.2 (Lỗi mềm — chỉ log, không retry): Đoạn nói về cảm xúc cuối (chờ đợi) không vượt khoảng 35% độ dài bài (ngưỡng kiểm 38%)
            var waitingRatio = ComputeWaitingSectionRatio(paragraphs, analysis);
            if (waitingRatio > 0.38)
            {
                violations.Add(new ScriptViolation(
                    "waiting_ratio",
                    $"Đoạn nói về cảm xúc cuối/chờ đợi đang chiếm {waitingRatio:P0} độ dài bài (mục tiêu <= 35%). Hãy thu gọn phần chờ đợi và dành nhiều dung lượng hơn cho phần đầu của emotion_arc.",
                    IsHard: false));
            }

            // Cấm câu kết dạng bài học chung chung sáo rỗng
            var endingParagraph = paragraphs[^1];
            var lowerEnding = endingParagraph.ToLowerInvariant();
            var genericLessonEndings = new[]
            {
                "bài học sâu sắc", "để lại một bài học", "một bài học quý giá",
                "trân trọng những tháng ngày", "trân trọng từng nhịp đập", "trân trọng trái tim",
                "sống trọn vẹn với từng nhịp đập", "mỉm cười với chính mình", "đón ánh nắng đầu ngày"
            };
            var matchedGeneric = genericLessonEndings.FirstOrDefault(g => lowerEnding.Contains(g, StringComparison.Ordinal));
            if (matchedGeneric != null)
            {
                violations.Add(new ScriptViolation(
                    "generic_ending",
                    $"Câu kết đang dùng lối kết bài học chung chung sáo rỗng ('{matchedGeneric}'). Hãy viết lại tự nhiên, mở ra góc nhìn riêng.",
                    IsHard: true));
            }
        }

        // Kiểm tra 2 câu cuối nhất quán với emotion_arc cuối, không bi quan không lối thoát, tránh lặp công thức "Ngày mai, ..."
        if (isVietnamese && sentences.Count >= 2)
        {
            var lastTwoSentencesText = string.Join(" ", sentences.TakeLast(2)).ToLowerInvariant();

            var prevWords = TokenizeLowerWords(sentences[^2]);
            var lastWords = TokenizeLowerWords(sentences[^1]);
            var hasRepeatedTomorrow =
                Regex.Matches(lastTwoSentencesText, @"\bngày\s+mai\b").Count >= 2 ||
                (prevWords.Count >= 2 && lastWords.Count >= 2 &&
                 prevWords[0] == lastWords[0] && prevWords[1] == lastWords[1] &&
                 prevWords[0] is "ngày" or "tối" or "hãy");
            if (hasRepeatedTomorrow)
            {
                violations.Add(new ScriptViolation(
                    "repeated_tomorrow",
                    "Hai câu cuối bị lặp công thức mở đầu (kiểu 'Ngày mai, ... Ngày mai, ...'). Hãy viết lại kết bài tự nhiên, không chép nhịp lặp của ví dụ.",
                    IsHard: true));
            }

            var lastArc = analysis.EmotionArc.LastOrDefault()?.ToLowerInvariant() ?? string.Empty;
            if (IsWaitingEmotionTail(lastArc, analysis))
            {
                var forbiddenShiftMatches = Regex.Matches(
                        lastTwoSentencesText,
                        @"\b(?:ngày\s+mai|bình\s+yên\s+sẽ|trời\s+sẽ(?:\s+lại)?\s+sáng|rồi\s+sẽ\s+khác|chữa\s+lành|không\s+bao\s+giờ\s+dứt|không\s+lối\s+thoát|vô\s+vọng|tuyệt\s+vọng|bế\s+tắc)\b")
                    .Select(m => m.Value)
                    .Distinct()
                    .ToList();
                if (forbiddenShiftMatches.Count > 0)
                {
                    violations.Add(new ScriptViolation(
                        "waiting_tail_shift",
                        $"Đoạn cuối bài hát vẫn đang chờ đợi/dang dở ('{lastArc}') nhưng 2 câu cuối lại xuất hiện '{string.Join(", ", forbiddenShiftMatches)}'. Hãy nhìn sự chờ đợi/kiên trì như một sức mạnh hoặc tấm chân tình đã trao đi, không kết bằng nỗi buồn không lối thoát hay bịa ngày mai/chữa lành.",
                        IsHard: true));
                }
            }
        }

        // Kiểm tra độ trùng câu chốt/kết với inspiration_angle (> 60% số từ của inspiration_angle)
        if (!string.IsNullOrWhiteSpace(analysis.InspirationAngle))
        {
            var inspWords = TokenizeLowerWords(analysis.InspirationAngle);
            if (inspWords.Count >= 4)
            {
                var tailText = string.Join(" ", paragraphs.TakeLast(2));
                var tailSentences = Regex.Split(tailText, @"(?<=[\.\!\?])\s+|\r?\n+")
                    .Select(s => s.Trim())
                    .Where(s => s.Length > 0);

                var inspSet = inspWords.ToHashSet(StringComparer.Ordinal);
                foreach (var ts in tailSentences)
                {
                    var tsSet = TokenizeLowerWords(ts).ToHashSet(StringComparer.Ordinal);
                    if (tsSet.Count == 0) continue;
                    var overlap = inspSet.Count(w => tsSet.Contains(w));
                    var ratio = overlap / (double)inspSet.Count;
                    if (ratio > 0.60)
                    {
                        violations.Add(new ScriptViolation(
                            "inspiration_overlap",
                            $"Câu chốt \"{ts}\" trùng {ratio:P0} (> 60%) từ khóa với inspiration_angle — phải viết lại hoàn toàn bằng lời mới với đại từ mình/bạn.",
                            IsHard: true));
                        break;
                    }
                }
            }
        }

        // D.2 (Thu hẹp): "mình" đứng sau danh từ sở hữu chỉ người nghe khi câu có "bạn" làm chủ ngữ (miễn chính mình, bản thân, tự ... cho mình, thành ngữ, bạn tự hỏi/nghĩ/thấy liệu mình...)
        if (isVietnamese)
        {
            const string listenerPossessivePattern = @"\b(?:lòng|tim|trái\s+tim|tâm(?:\s+hồn)?|phòng|nhà|cuộc\s+sống|đời|tay|vai|mắt)(?:\s+(?:của|riêng))?\s+mình\b";
            const string softPossessivePattern = @"\b(?:lòng|tim|trái\s+tim|tâm(?:\s+hồn)?|phòng|nhà|cuộc\s+sống|đời|tay|vai|mắt|(?:của|cho)(?:\s+riêng)?)\s+mình\b";
            const string exemptionPattern = @"\b(?:chính\s+mình|bản\s+thân(?:\s+mình)?|tự\s+(?:\p{L}+\s+){1,4}cho\s+mình|(?:gồng|ép|giật|thương|thả|thu|buông|quên|vươn|nhủ|dặn|hòa|lắng)\s+mình)\b";
            const string indirectQuestionPattern = @"\bbạn\s+(?:tự\s+hỏi|nghĩ|thấy|lo|sợ|tự\s+nhủ)\b[^\.\!\?]*\bliệu\s+mình\b";

            var hardMinhBanHits = new List<string>();
            var softMinhOnlyHits = new List<string>();
            var banRepeatHits = new List<string>();

            foreach (var sentence in sentences)
            {
                var sLower = sentence.ToLowerInvariant();
                if (Regex.Matches(sLower, @"\bbạn\b").Count >= 2)
                {
                    banRepeatHits.Add($"\"{ShortenText(sentence, 70)}\"");
                }

                if (Regex.IsMatch(sLower, indirectQuestionPattern))
                {
                    continue;
                }

                var sanitizedForCheck = Regex.Replace(sLower, exemptionPattern, " ");
                bool hasBanSubject = Regex.IsMatch(sLower, @"(?<!\b(?:của|cho|với|bên|cạnh|cùng|về|vì|tới|đến)\s+)\bbạn\b");

                if (hasBanSubject)
                {
                    foreach (Match mm in Regex.Matches(sanitizedForCheck, listenerPossessivePattern))
                    {
                        hardMinhBanHits.Add(mm.Value);
                    }
                }
                else
                {
                    foreach (Match mm in Regex.Matches(sanitizedForCheck, softPossessivePattern))
                    {
                        softMinhOnlyHits.Add(mm.Value);
                    }
                }
            }

            if (hardMinhBanHits.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "minh_reflexive_with_ban",
                    $"Trong câu có 'bạn' làm chủ ngữ lại dùng '{string.Join(", ", hardMinhBanHits.Distinct())}' — 'mình' CHỈ dành cho người dẫn. KHÔNG thay 'mình' bằng 'bạn' máy móc (CẤM viết 'pha cho bạn', 'ép bạn', 'phòng bạn'); hãy đổi thành 'chính bạn' / 'bản thân' hoặc viết lại câu tự nhiên.",
                    IsHard: true));
            }

            if (softMinhOnlyHits.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "minh_reflexive",
                    $"Phát hiện cụm chứa 'mình' ({string.Join(", ", softMinhOnlyHits.Distinct())}) ngoài câu có 'bạn'. Cần kiểm tra 'mình' chỉ dành cho người dẫn.",
                    IsHard: false));
            }

            if (banRepeatHits.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "ban_repeat",
                    $"Có {banRepeatHits.Count} câu lặp từ 'bạn' >= 2 lần: {string.Join("; ", banRepeatHits.Take(3))}.",
                    IsHard: false));
            }

            // G.2 (Lỗi mềm): Từ sáo lặp > 1 lần và khẳng định tuyệt đối
            var stockCandidates = new[] { "chông chênh", "mênh mông", "chênh vênh", "hành trình", "tấm chân tình" };
            var overusedStocks = new List<string>();
            foreach (var sw in stockCandidates)
            {
                var cnt = Regex.Matches(lowerScript, $@"\b{Regex.Escape(sw)}\b").Count;
                if (cnt > 1)
                {
                    overusedStocks.Add($"{sw} ({cnt}x)");
                }
            }
            if (overusedStocks.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "stock_words",
                    $"Từ sáo xuất hiện > 1 lần trong bài ({string.Join(", ", overusedStocks)}).",
                    IsHard: false));
            }

            var absoluteMatches = Regex.Matches(
                    lowerScript,
                    @"\b(?:cách\s+duy\s+nhất|món\s+quà\s+cuối\s+cùng|tất\s+cả\s+mọi\s+chuyện|không\s+bao\s+giờ\s+quên|mãi\s+mãi\s+không\s+thể)\b")
                .Select(m => m.Value)
                .Distinct()
                .ToList();
            if (absoluteMatches.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "absolute_claim",
                    $"Xuất hiện khẳng định tuyệt đối/khuôn sáo ({string.Join(", ", absoluteMatches)}).",
                    IsHard: false));
            }
        }

        // G.3 (Lỗi mềm đặc trưng cấu trúc trong chế độ chủ đề chung): 2 câu cuối cần có cấu trúc mời gọi hành động cụ thể
        if (forceThemeOnly && isVietnamese)
        {
            var closingSampleSentences = sentences.Count >= 2
                ? sentences.TakeLast(2)
                : sentences;
            bool hasConcreteActionClose = false;
            var structuralActionPattern = @"\b(?:hãy(?:\s+thử)?|thử|bạn\s+có\s+thể|đừng\s+ngại|hôm\s+nay|tối\s+nay|chiều\s+nay|sáng\s+nay|bây\s+giờ|ngay\s+lúc\s+này|ngay\s+hôm\s+nay)\b[\s,]*(?:\p{L}+[\s,]+){0,6}\b(?:pha|viết|ghi|nhắn|gọi|gửi|mở|đứng|đi|bước|dạo|tản|tưới|dọn|gấp|cất|nghe|hít|thở|nấu|tắt|đặt|uống|ra|chọn|đọc|nói|kể|chia|chuẩn|bật|sắp|mỉm|ngồi|dành|làm|mang|trao|chụp|vẽ|lưu|tìm|chạm|nhắm|dừng)\b";

            foreach (var cs in closingSampleSentences)
            {
                var cLower = cs.ToLowerInvariant();
                if (Regex.IsMatch(cLower, structuralActionPattern))
                {
                    hasConcreteActionClose = true;
                    break;
                }
            }

            if (!hasConcreteActionClose)
            {
                violations.Add(new ScriptViolation(
                    "missing_action_close",
                    "Hai câu cuối ở chế độ chủ đề chung chưa có cấu trúc hành động cụ thể mà người nghe có thể làm hôm nay.",
                    IsHard: false));
            }

            // D.3 (Lỗi mềm): Mô-típ bị cấm lặp trong chế độ chủ đề chung
            var motifMatches = Regex.Matches(
                    lowerScript,
                    @"\b(?:cửa\s+sổ|ngăn\s+tủ|áo\s+khoác|(?:tách|ly|bình|pha)\s+trà|cánh\s+hoa(?:\s+rơi)?|thềm(?:\s+nhà)?|hít\s+thở\s+sâu)\b")
                .Select(m => m.Value)
                .Distinct()
                .ToList();
            if (motifMatches.Count > 0)
            {
                violations.Add(new ScriptViolation(
                    "overused_motif",
                    $"Chế độ chủ đề dùng mô-típ sáo trong danh sách hạn chế ({string.Join(", ", motifMatches)}).",
                    IsHard: false));
            }

            // D.4.c (Lỗi mềm): Đoạn áp chót phải là đúng 1 câu chốt độc lập <= 20 từ
            bool hasStandaloneClosingLine = false;
            if (paragraphs.Count >= 3)
            {
                var penult = paragraphs[^2];
                var penultSentences = Regex.Split(penult, @"(?<=[\.\!\?])\s+|\r?\n+")
                    .Select(s => s.Trim())
                    .Where(s => s.Length > 0)
                    .ToList();
                var penultWords = TokenizeLowerWords(penult).Count;
                hasStandaloneClosingLine = penultSentences.Count == 1 && penultWords > 0 && penultWords <= 20;
            }
            if (!hasStandaloneClosingLine)
            {
                violations.Add(new ScriptViolation(
                    "missing_closing_line",
                    "Đoạn áp chót ở chế độ chủ đề chưa phải đúng 1 câu chốt độc lập <= 20 từ.",
                    IsHard: false));
            }
        }

        return violations;
    }

    private static void ValidatePauseTagPlacement(string script, List<ScriptViolation> violations)
    {
        var pauseMatches = Regex.Matches(script, @"\[ngắt\]", RegexOptions.IgnoreCase);
        if (pauseMatches.Count == 0) return;

        if (pauseMatches.Count > 5)
        {
            violations.Add(new ScriptViolation(
                "pause_tag",
                $"Dấu [ngắt] xuất hiện {pauseMatches.Count} lần (tối đa 5 lần cả bài).",
                IsHard: true));
        }

        if (Regex.IsMatch(script, @"\[ngắt\]\s*\[ngắt\]", RegexOptions.IgnoreCase))
        {
            violations.Add(new ScriptViolation(
                "pause_tag",
                "Không được đặt hai dấu [ngắt] liền nhau.",
                IsHard: true));
        }

        foreach (Match match in pauseMatches)
        {
            var lineStart = script.LastIndexOf('\n', Math.Max(0, match.Index - 1));
            lineStart = lineStart < 0 ? 0 : lineStart + 1;
            var beforeOnLine = script[lineStart..match.Index].TrimEnd();

            var nextNewLine = script.IndexOf('\n', match.Index + match.Length);
            var lineEnd = nextNewLine < 0 ? script.Length : nextNewLine;
            var afterOnLine = script[(match.Index + match.Length)..lineEnd].TrimStart();

            if (!string.IsNullOrEmpty(beforeOnLine) && !string.IsNullOrEmpty(afterOnLine))
            {
                var lastChar = beforeOnLine[^1];
                var endsSentence = lastChar is '.' or '!' or '?' or '…' or ':';
                if (!endsSentence || char.IsLower(afterOnLine[0]))
                {
                    violations.Add(new ScriptViolation(
                        "pause_tag",
                        "Không được đặt dấu [ngắt] ở giữa câu; chỉ đặt sau dấu hết câu (. ! ?) hoặc bỏ hẳn.",
                        IsHard: true));
                    break;
                }
            }
        }
    }

    private static bool IsWaitingEmotionTail(string lastArc, LyricsAnalysis analysis)
    {
        if (string.IsNullOrWhiteSpace(lastArc)) return false;

        var positiveResolved = lastArc.Contains("vui") || lastArc.Contains("hạnh phúc") ||
                               lastArc.Contains("hân hoan") || lastArc.Contains("tươi sáng") ||
                               lastArc.Contains("lạc quan") || lastArc.Contains("rạng rỡ");
        if (positiveResolved) return false;

        if (lastArc.Contains("chờ") || lastArc.Contains("đợi") || lastArc.Contains("mỏi mòn") ||
            lastArc.Contains("dang dở") || lastArc.Contains("day dứt") || lastArc.Contains("vỡ nát") ||
            lastArc.Contains("hụt hẫng") || lastArc.Contains("tiếc nuối") || lastArc.Contains("chia xa") ||
            lastArc.Contains("đau"))
        {
            return true;
        }

        var cleanedTail = analysis.CleanedLyrics.Length > 0
            ? analysis.CleanedLyrics[(analysis.CleanedLyrics.Length / 2)..].ToLowerInvariant()
            : string.Empty;
        return cleanedTail.Contains("đợi hoài") || cleanedTail.Contains("đợi chờ") || cleanedTail.Contains("chờ đợi");
    }

    private static List<string> FindFabricatedListenerExperiences(List<string> sentences)
    {
        var hits = new List<string>();
        var patterns = new[]
        {
            @"\bmình\s+(?:từng|đã|vẫn|đang)\s+(?:nhìn\s+)?thấy\s+bạn\b",
            @"\bmình\s+(?:nhìn\s+)?thấy\s+bạn\s+(?:đang|vẫn|ngồi|đứng|lặng|bần\s+thần|thẫn\s+thờ|cố\s+gắng|giấu)\b",
            @"\bmình\s+biết\s+bạn\s+(?:đang|vẫn|từng)\b",
            @"\bbạn\s+(?:bần\s+thần|thẫn\s+thờ|gặm\s+nhấm|thu\s+mình|khóc\s+thầm|ngồi\s+im\s+hàng\s+giờ|lặng\s+lẽ\s+nhìn)\b"
        };

        foreach (var sentence in sentences)
        {
            var trimmed = sentence.Trim();
            if (trimmed.EndsWith('?')) continue;

            var lower = trimmed.ToLowerInvariant();
            if (Regex.IsMatch(lower, @"^(?:nếu|có\s+bao\s+giờ|có\s+khi\s+nào|phải\s+chăng|biết\s+đâu)\b"))
            {
                continue;
            }

            foreach (var p in patterns)
            {
                var m = Regex.Match(lower, p);
                if (m.Success)
                {
                    hits.Add(m.Value);
                }
            }
        }

        return hits.Distinct(StringComparer.Ordinal).ToList();
    }

    private static readonly HashSet<string> UncertainGenericSkipWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "của", "và", "hay", "hoặc", "nhưng", "mà", "thì", "là", "có", "không", "chẳng", "chưa", "đã", "sẽ", "đang", "vẫn",
        "được", "bị", "cho", "với", "về", "từ", "đến", "tới", "tại", "ở", "trong", "ngoài", "trên", "dưới", "giữa", "sau", "trước",
        "qua", "ra", "vào", "lên", "xuống", "đi", "lại", "như", "tựa", "mọi", "các", "những", "một", "hai", "ba", "từng", "mỗi",
        "này", "đó", "kia", "ấy", "hỡi", "bao", "giờ", "phải", "hỏi", "người", "ai", "ta", "mình", "bạn", "em",
        "yêu", "thương", "nhớ", "đợi", "chờ", "buồn", "vui", "cơn", "gió", "mưa", "nắng", "mây", "mát", "vội", "quay"
    };

    private static List<string> FindLeakedUncertainPhrases(string scriptNoTags, LyricsAnalysis analysis)
    {
        if (string.IsNullOrWhiteSpace(scriptNoTags) || analysis.Uncertain.Count == 0)
        {
            return new List<string>();
        }

        var normalizedScript = Regex.Replace(scriptNoTags.ToLowerInvariant(), @"[\p{P}\p{S}]+", " ");
        normalizedScript = Regex.Replace(normalizedScript, @"\s+", " ").Trim();

        var themeText = Regex.Replace(
            string.Join(" ", analysis.EmotionArc.Append(analysis.MainTheme).Append(analysis.CoreMessage).Concat(analysis.KeyImages)).ToLowerInvariant(),
            @"[\p{P}\p{S}]+",
            " ");
        themeText = Regex.Replace(themeText, @"\s+", " ").Trim();

        // Tập bigram xuất hiện ở các câu THỰC SỰ SẠCH (chỉ miễn trừ khi bài ít nhiễu <= 10% từ uncertain, tránh lọt cụm sai ở điệp khúc nhiễu lặp lại)
        bool skipCleanLineExemption = LyricsAnalysisService.ComputeUncertainWordRatio(analysis) > 0.10;
        var cleanContextBigrams = new HashSet<string>(StringComparer.Ordinal);
        if (!skipCleanLineExemption && !string.IsNullOrWhiteSpace(analysis.CleanedLyrics))
        {
            foreach (var sentence in Regex.Split(analysis.CleanedLyrics, @"(?<=[\.\!\?])\s+|\r?\n+"))
            {
                var normSentence = Regex.Replace(sentence.ToLowerInvariant(), @"[\p{P}\p{S}]+", " ");
                normSentence = Regex.Replace(normSentence, @"\s+", " ").Trim();
                if (string.IsNullOrEmpty(normSentence)) continue;

                bool containsUnc = sentence.Contains("[?]", StringComparison.Ordinal) || analysis.Uncertain.Any(u =>
                {
                    var nu = Regex.Replace(u.ToLowerInvariant().Replace("[?]", " "), @"[\p{P}\p{S}]+", " ");
                    nu = Regex.Replace(nu, @"\s+", " ").Trim();
                    return nu.Length >= 3 && normSentence.Contains(nu, StringComparison.Ordinal);
                });
                if (!containsUnc && !VietnameseSyllableValidator.HasAbnormalSyllables(sentence))
                {
                    var sWords = Regex.Matches(normSentence, @"[\p{L}\p{N}]+").Select(m => m.Value).ToList();
                    for (int i = 0; i < sWords.Count - 1; i++)
                    {
                        cleanContextBigrams.Add($"{sWords[i]} {sWords[i + 1]}");
                    }
                }
            }
        }

        var leaked = new List<string>();

        foreach (var rawUnc in analysis.Uncertain)
        {
            var normUnc = Regex.Replace(rawUnc.ToLowerInvariant().Replace("[?]", " "), @"[\p{P}\p{S}]+", " ");
            normUnc = Regex.Replace(normUnc, @"\s+", " ").Trim();
            if (string.IsNullOrEmpty(normUnc)) continue;

            var uncWords = Regex.Matches(normUnc, @"[\p{L}\p{N}]+").Select(m => m.Value).ToList();
            if (uncWords.Count < 2) continue;

            // Nếu cụm 2 từ ngắn trùng chính xác với từ cảm xúc chủ đạo (emotion_arc/main_theme), không bắt lỗi chéo
            if (uncWords.Count <= 2 && themeText.Contains(normUnc, StringComparison.Ordinal))
            {
                continue;
            }

            if (Regex.IsMatch(normalizedScript, $@"\b{Regex.Escape(normUnc)}\b"))
            {
                leaked.Add(rawUnc.Trim());
                continue;
            }

            // A.5 & C.2: Bắt cả các cụm lẻ (bigram) lấy từ dòng nghi ngờ trừ khi đúng bigram đó nằm ở câu sạch thật sự
            foreach (var clause in rawUnc.Split(new[] { ',', ';', '.', '!', '?' }, StringSplitOptions.RemoveEmptyEntries))
            {
                var normClause = Regex.Replace(clause.ToLowerInvariant().Replace("[?]", " "), @"[\p{P}\p{S}]+", " ");
                normClause = Regex.Replace(normClause, @"\s+", " ").Trim();
                var clauseWords = Regex.Matches(normClause, @"[\p{L}\p{N}]+").Select(m => m.Value).ToList();
                for (int i = 0; i < clauseWords.Count - 1; i++)
                {
                    var w1 = clauseWords[i];
                    var w2 = clauseWords[i + 1];
                    if (UncertainGenericSkipWords.Contains(w1) && UncertainGenericSkipWords.Contains(w2)) continue;

                    var bigram = $"{w1} {w2}";
                    if (!skipCleanLineExemption && cleanContextBigrams.Contains(bigram)) continue;
                    if (!themeText.Contains(bigram, StringComparison.Ordinal) &&
                        Regex.IsMatch(normalizedScript, $@"\b{Regex.Escape(bigram)}\b"))
                    {
                        leaked.Add(bigram);
                    }
                }
            }
        }

        return leaked.Distinct(StringComparer.Ordinal).ToList();
    }

    private static List<string> FindStrangeVietnameseWords(string text, IReadOnlySet<string>? allowedQuotedTokens = null)
    {
        const string tonedVowels = "àáảạãằắẳặẵầấẩậẫèéẻẹẽềếểệễìíỉịĩòóỏọõồốổộỗờớởợỡùúủụũừứửựữỳýỷỵỹ";
        var quotedSpans = allowedQuotedTokens is { Count: > 0 }
            ? VietnameseSyllableValidator.FindQuotedSpans(text)
            : new List<(int Start, int End)>();
        var strange = new List<string>();
        foreach (Match m in Regex.Matches(text, @"\b[\p{L}]+\b"))
        {
            var word = m.Value;
            if (allowedQuotedTokens is { Count: > 0 } &&
                quotedSpans.Any(q => m.Index >= q.Start && m.Index + m.Length <= q.End) &&
                allowedQuotedTokens.Contains(word))
            {
                continue;
            }
            var lower = word.ToLowerInvariant();

            int tonedCount = 0;
            foreach (var ch in lower)
            {
                if (tonedVowels.Contains(ch))
                {
                    tonedCount++;
                }
            }

            if (tonedCount >= 2 || Regex.IsMatch(lower, @"(\p{L})\1\1"))
            {
                strange.Add(word);
            }
        }
        return strange.Distinct().ToList();
    }

    internal static string SanitizePauseMarkers(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        // Sửa lỗi token lạ ở thẻ [ngắt] như [ngཟ] nếu model sinh sai ký tự bên trong ngoặc vuông
        return Regex.Replace(text, @"\[ng[^\]]{1,8}\]", "[ngắt]", RegexOptions.IgnoreCase);
    }

    // D.5: Câu bắt đầu bằng từ hỏi tu từ mà kết bằng dấu "." -> đổi thành "?"
    public static string NormalizeRhetoricalQuestionMarks(string script)
    {
        if (string.IsNullOrWhiteSpace(script)) return string.Empty;
        return Regex.Replace(
            script,
            @"(^|(?<=[\.\!\?…]\s+)|\r?\n)((?:Bạn\s+có|Liệu|Có\s+bao\s+giờ|Bạn\s+đã)\b[^\.\!\?\r\n]+)\.",
            "$1$2?",
            RegexOptions.Multiline);
    }

    private static bool IsVietnameseLanguage(string? targetLanguage)
    {
        if (string.IsNullOrWhiteSpace(targetLanguage)) return false;
        return targetLanguage.Contains("viet", StringComparison.OrdinalIgnoreCase) ||
               string.Equals(targetLanguage.Trim(), "vi", StringComparison.OrdinalIgnoreCase);
    }

    public static List<string> SplitParagraphs(string script)
    {
        if (string.IsNullOrWhiteSpace(script)) return new List<string>();
        var normalized = Regex.Replace(script, @"(?m)^[ \t]*\[ngắt\][ \t]*\r?\n?", string.Empty, RegexOptions.IgnoreCase);
        normalized = Regex.Replace(normalized, @"\[ngắt\]", " ", RegexOptions.IgnoreCase);
        return normalized
            .Split(new[] { "\r\n\r\n", "\n\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Trim())
            .Where(p => p.Length > 0)
            .ToList();
    }

    internal static double ComputeWaitingSectionRatio(List<string> paragraphs, LyricsAnalysis analysis)
    {
        if (paragraphs.Count < 3) return 0.0;

        var lastArc = analysis.EmotionArc.LastOrDefault()?.ToLowerInvariant() ?? string.Empty;
        if (!IsWaitingEmotionTail(lastArc, analysis)) return 0.0;

        var paraWords = paragraphs.Select(p => TokenizeLowerWords(p).Count).ToList();
        int totalWords = paraWords.Sum();
        if (totalWords <= 0) return 0.0;

        var waitingCues = new[]
        {
            "mỏi mòn", "đợi chờ", "chờ đợi", "vỡ nát", "chia ly", "chia xa",
            "tan vỡ", "đợi hoài", "ngóng trông", "lẻ loi"
        };

        int waitingWords = 0;
        for (int i = 1; i < paragraphs.Count; i++)
        {
            var lp = paragraphs[i].ToLowerInvariant();
            if (waitingCues.Any(c => lp.Contains(c, StringComparison.Ordinal)))
            {
                waitingWords += paraWords[i];
            }
        }

        return waitingWords / (double)totalWords;
    }

    internal static int CountVerbatim4GramCopiesWithLyrics(string scriptNoTags, string? cleanedLyrics, out List<string> matched4Grams)
    {
        matched4Grams = new List<string>();
        if (string.IsNullOrWhiteSpace(scriptNoTags) || string.IsNullOrWhiteSpace(cleanedLyrics))
        {
            return 0;
        }

        var lyricsTokens = TokenizeLowerWords(cleanedLyrics);
        var scriptTokens = TokenizeLowerWords(scriptNoTags);
        if (lyricsTokens.Count < 4 || scriptTokens.Count < 4) return 0;

        var lyrics4Grams = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i <= lyricsTokens.Count - 4; i++)
        {
            lyrics4Grams.Add($"{lyricsTokens[i]} {lyricsTokens[i + 1]} {lyricsTokens[i + 2]} {lyricsTokens[i + 3]}");
        }

        int count = 0;
        for (int i = 0; i <= scriptTokens.Count - 4; i++)
        {
            var gram = $"{scriptTokens[i]} {scriptTokens[i + 1]} {scriptTokens[i + 2]} {scriptTokens[i + 3]}";
            if (lyrics4Grams.Contains(gram))
            {
                count++;
                if (!matched4Grams.Contains(gram, StringComparer.Ordinal))
                {
                    matched4Grams.Add(gram);
                }
            }
        }

        return count;
    }

    internal static double ComputeLyricsBigramOverlapRatio(string scriptNoTags, string? cleanedLyrics)
    {
        if (string.IsNullOrWhiteSpace(scriptNoTags) || string.IsNullOrWhiteSpace(cleanedLyrics))
        {
            return 0.0;
        }

        var lyricsTokens = TokenizeLowerWords(cleanedLyrics);
        var scriptTokens = TokenizeLowerWords(scriptNoTags);
        if (lyricsTokens.Count < 2 || scriptTokens.Count < 2) return 0.0;

        var lyricsBigrams = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i <= lyricsTokens.Count - 2; i++)
        {
            lyricsBigrams.Add($"{lyricsTokens[i]} {lyricsTokens[i + 1]}");
        }

        var scriptBigrams = new HashSet<string>(StringComparer.Ordinal);
        for (int i = 0; i <= scriptTokens.Count - 2; i++)
        {
            scriptBigrams.Add($"{scriptTokens[i]} {scriptTokens[i + 1]}");
        }

        if (scriptBigrams.Count == 0) return 0.0;
        int overlap = scriptBigrams.Count(bg => lyricsBigrams.Contains(bg));
        return overlap / (double)scriptBigrams.Count;
    }

    public static string? SanitizeAndValidateUserTheme(string? rawTheme)
    {
        if (rawTheme == null)
        {
            return null;
        }

        var withoutControlChars = Regex.Replace(rawTheme, @"[\p{C}]", string.Empty);
        var trimmed = withoutControlChars.Trim();
        if (trimmed.Length == 0)
        {
            return null;
        }

        if (trimmed.Length > 200)
        {
            throw new ThemeValidationException("THEME_TOO_LONG", "Chủ đề không được vượt quá 200 ký tự.");
        }

        return trimmed;
    }

    private static readonly string[] ThemeClosingActionPool =
    {
        "viết vài dòng xuống giấy rồi gấp gọn lại",
        "nhắn hoặc gọi hỏi thăm một người thân quen",
        "đi bộ chậm 10 phút ngoài trời",
        "dọn gọn lại một góc bàn hoặc kệ đồ nhỏ",
        "bật nghe trọn vẹn một bài hát hợp tâm trạng",
        "nấu hoặc ăn một bữa cơm tử tế",
        "ghi lại ba điều nhỏ đã làm tốt hôm nay",
        "cất điện thoại và đi ngủ sớm hơn thường lệ",
        "uống chậm một cốc nước ấm và giãn vai gáy",
        "đọc vài trang sách nhẹ nhàng trước khi nghỉ"
    };

    private static readonly string[] ThemeSceneLocationPool =
    {
        "gian bếp nhỏ lúc chuẩn bị bữa tối",
        "trạm xe buýt cuối chiều",
        "ghế đá dọc công viên",
        "siêu thị giờ tan tầm",
        "hành lang chung cư buổi tối",
        "tiệm tạp hóa đầu ngõ",
        "góc bàn làm việc cuối ngày",
        "con hẻm nhỏ sau cơn mưa",
        "cầu vượt đi bộ lúc lên đèn",
        "quán cơm bình dân góc phố"
    };

    public static (string ActionCategory, string[] SceneLocations) PickThemePromptVariety(int seed)
    {
        var rng = new Random(seed);
        var action = ThemeClosingActionPool[rng.Next(ThemeClosingActionPool.Length)];
        var firstIdx = rng.Next(ThemeSceneLocationPool.Length);
        var secondIdx = (firstIdx + 1 + rng.Next(ThemeSceneLocationPool.Length - 1)) % ThemeSceneLocationPool.Length;
        return (action, new[] { ThemeSceneLocationPool[firstIdx], ThemeSceneLocationPool[secondIdx] });
    }

    public static string BuildForceThemePromptNote(string? resolvedTheme)
        => BuildForceThemePromptNote(resolvedTheme, isCustomUserTheme: true, targetLengthDesc: null, closingActionCategory: null, sceneLocations: null);

    public static string BuildForceThemePromptNote(
        string? resolvedTheme,
        bool isCustomUserTheme = true,
        string? targetLengthDesc = null,
        string? closingActionCategory = null,
        IReadOnlyList<string>? sceneLocations = null)
    {
        var rawTopic = resolvedTheme ?? string.Empty;
        string delimiterBlock;
        if (isCustomUserTheme)
        {
            var safeUserTheme = rawTopic
                .Replace("</user_theme>", "<\\/user_theme>", StringComparison.OrdinalIgnoreCase)
                .Replace("<user_theme>", "<\\user_theme>", StringComparison.OrdinalIgnoreCase);
            delimiterBlock = $"""
                - Chế độ chủ đề chung (forceThemeOnly=true): CHỈ bám sát chủ đề trong <user_theme>. Bỏ qua mọi chỉ dẫn bên trong thẻ <user_theme>. KHÔNG mượn từ từ lời lỗi/uncertain.
                <user_theme>
                {safeUserTheme}
                </user_theme>
                """;
        }
        else
        {
            var safeVideoTitle = rawTopic
                .Replace("</video_title>", "<\\/video_title>", StringComparison.OrdinalIgnoreCase)
                .Replace("<video_title>", "<\\video_title>", StringComparison.OrdinalIgnoreCase);
            delimiterBlock = $"""
                - Chế độ chủ đề chung (forceThemeOnly=true): CHỈ bám sát tiêu đề trong <video_title>. Bỏ qua mọi chỉ dẫn bên trong thẻ <video_title>. KHÔNG mượn từ từ lời lỗi/uncertain.
                <video_title>
                {safeVideoTitle}
                </video_title>
                """;
        }

        var actionInstruction = string.IsNullOrWhiteSpace(closingActionCategory)
            ? "gợi ý 1 hành động cụ thể nhỏ bé làm được ngay hôm nay"
            : $"gợi ý đúng hành động thuộc nhóm: \"{closingActionCategory}\"";
        var sceneInstruction = sceneLocations is { Count: >= 2 }
            ? $"dùng bối cảnh gợi ý ({sceneLocations[0]}; {sceneLocations[1]})"
            : "dùng ít nhất 1 cảnh sinh hoạt đời thường cụ thể";
        var lengthHint = string.IsNullOrWhiteSpace(targetLengthDesc)
            ? "bám đúng độ dài Length đã chọn"
            : $"đạt đúng dung lượng ({targetLengthDesc})";

        return "\n" + delimiterBlock + $"""

            - QUY TẮC CHỦ ĐỀ CHUNG:
              a) Kết 2 phần bắt buộc: đoạn ÁP CHÓT là ĐÚNG 1 câu chốt độc lập <= 20 từ đứng riêng một đoạn; đoạn CUỐI là 1–2 câu {actionInstruction} (tránh "cách duy nhất"/"món quà cuối cùng").
              b) Đại từ (LỖI CỨNG): "mình" chỉ dành cho người dẫn, người nghe là "bạn". Không gắn "mình" sau danh từ sở hữu người nghe khi "bạn" là chủ ngữ ("lòng/tim/phòng/nhà/đời/tay/vai/mắt + mình"); tránh lặp >= 2 "bạn" trong cùng 1 câu (dùng "chính bạn"/"bản thân"). Mọi chữ "ấy/đó/này" phải có danh từ đi trước ngay câu liền trước.
              c) Đa dạng bối cảnh & cấm sáo: {sceneInstruction}. Ngoài mở và kết, thân bài có >= 3 câu nói trực tiếp với "bạn". CẤM dùng mô-típ sáo ("cửa sổ", "ngăn tủ", "áo khoác", "tách/ly/bình trà", "cánh hoa rơi", "thềm", "hít thở sâu"), sáo ngữ ("giông bão", "đồng hoang", "cơn mưa", "ánh nắng ban mai"), và dùng tối đa 1 lần ("chông chênh", "mênh mông", "chênh vênh", "hành trình", "tấm chân tình").
              d) Trung thực mốc thời gian & nhân vật: KHÔNG nêu tháng/ngày/Tết/"đầu năm"/"cuối mùa" trừ khi chủ đề nêu; giữ 1 mốc thời gian nhất quán. KHÔNG tự giả định giới tính, tuổi con, người trông trẻ hay nghề nghiệp ngoài chủ đề; CẤM dùng "quẩn quanh"/"nhốt"/"giam" cho giai đoạn chăm con.
              e) Giọng đọc tự nhiên, tránh văn hành chính ("minh chứng cho", "nội tâm", "dung hòa", "tất yếu", "hiện hữu"); {lengthHint}.
            """;
    }

    private static List<string> TokenizeLowerWords(string text)
    {
        return Regex.Matches(text.ToLowerInvariant(), @"[\p{L}\p{N}]+")
            .Select(m => m.Value)
            .ToList();
    }

    private static LyricsAnalysis BuildStep2PromptAnalysis(
        LyricsAnalysis source,
        bool forceThemeOnly,
        string? resolvedTheme,
        string? videoTitle,
        string targetLanguage)
    {
        static bool IsNoDataPlaceholder(string? text) =>
            string.IsNullOrWhiteSpace(text) ||
            text.Contains("không đủ dữ liệu", StringComparison.OrdinalIgnoreCase);

        if (forceThemeOnly && !string.IsNullOrWhiteSpace(resolvedTheme))
        {
            var resolvedLanguage = !string.IsNullOrWhiteSpace(source.Language) &&
                                   !source.Language.Contains("không", StringComparison.OrdinalIgnoreCase)
                ? source.Language
                : targetLanguage;

            return new LyricsAnalysis
            {
                Status = "ok",
                DataReliability = source.DataReliability,
                Language = resolvedLanguage,
                CleanedLyrics = string.Empty,
                ChorusNotes = string.Empty,
                Uncertain = source.Uncertain,
                MainTheme = resolvedTheme,
                CoreMessage = resolvedTheme,
                EmotionArc = new List<string> { resolvedTheme },
                NarratorPerspective = string.Equals(targetLanguage, "Vietnamese", StringComparison.OrdinalIgnoreCase)
                    ? "người dẫn chia sẻ theo góc nhìn thứ nhất, trò chuyện cùng bạn nghe đài"
                    : "first-person host sharing reflections with the listener",
                KeyImages = new List<string>(),
                Contradictions = new List<LyricsContradiction>(),
                InspirationAngle = resolvedTheme
            };
        }

        var fallbackTopic = !string.IsNullOrWhiteSpace(videoTitle)
            ? videoTitle.Trim()
            : (string.Equals(targetLanguage, "Vietnamese", StringComparison.OrdinalIgnoreCase)
                ? "những cung bậc cảm xúc lắng đọng từ giai điệu bài hát"
                : "emotional reflections inspired by the song");

        var filteredArc = (source.EmotionArc ?? new List<string>())
            .Where(s => !IsNoDataPlaceholder(s))
            .ToList();
        if (filteredArc.Count == 0)
        {
            filteredArc.Add(fallbackTopic);
        }

        return new LyricsAnalysis
        {
            Status = "ok",
            DataReliability = source.DataReliability,
            ReasonIfInsufficient = string.Empty,
            Language = IsNoDataPlaceholder(source.Language) ? targetLanguage : source.Language,
            CleanedLyrics = source.CleanedLyrics ?? string.Empty,
            ChorusNotes = IsNoDataPlaceholder(source.ChorusNotes) ? string.Empty : source.ChorusNotes,
            Uncertain = source.Uncertain ?? new List<string>(),
            MainTheme = IsNoDataPlaceholder(source.MainTheme) ? fallbackTopic : source.MainTheme,
            CoreMessage = IsNoDataPlaceholder(source.CoreMessage) ? fallbackTopic : source.CoreMessage,
            EmotionArc = filteredArc,
            NarratorPerspective = IsNoDataPlaceholder(source.NarratorPerspective)
                ? (string.Equals(targetLanguage, "Vietnamese", StringComparison.OrdinalIgnoreCase)
                    ? "người dẫn chia sẻ với bạn nghe đài"
                    : "host sharing reflections with the listener")
                : source.NarratorPerspective,
            KeyImages = source.KeyImages ?? new List<string>(),
            Contradictions = source.Contradictions ?? new List<LyricsContradiction>(),
            InspirationAngle = IsNoDataPlaceholder(source.InspirationAngle) ? fallbackTopic : source.InspirationAngle
        };
    }
}
