using System.Collections.Concurrent;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;
using VibeScript.Api.Models;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public interface ILyricsAnalysisService
{
    Task<LyricsAnalysis> AnalyzeLyricsAsync(
        string rawLyrics,
        string? videoTitle = null,
        string? platform = null,
        string? sourceType = null,
        string? confidence = null,
        CancellationToken cancellationToken = default);

    Task<LyricsAnalysis> AnalyzeLyricsAsync(
        string rawLyrics,
        string? videoTitle,
        string? platform,
        string? sourceType,
        string? confidence,
        bool bypassCache,
        CancellationToken cancellationToken = default)
        => AnalyzeLyricsAsync(rawLyrics, videoTitle, platform, sourceType, confidence, cancellationToken);
}

public class InsufficientLyricsException : InvalidOperationException
{
    public InsufficientLyricsException(string reason)
        : base(reason)
    {
    }
}

public sealed record FlaggedLyricsLineDto(int LineNo, string Text, string Status);

public class UnreliableLyricsException : InvalidOperationException
{
    public string ErrorCode { get; }
    public double UncertainLineRatio { get; }
    public IReadOnlyList<FlaggedLyricsLineDto> FlaggedLines { get; }
    public string? RequestId { get; }

    public UnreliableLyricsException(
        string message,
        double uncertainLineRatio,
        IReadOnlyList<FlaggedLyricsLineDto>? flaggedLines = null,
        string? requestId = null,
        string errorCode = "LYRICS_UNRELIABLE")
        : base(message)
    {
        ErrorCode = errorCode;
        UncertainLineRatio = uncertainLineRatio;
        FlaggedLines = flaggedLines ?? Array.Empty<FlaggedLyricsLineDto>();
        RequestId = requestId;
    }
}

/// <summary>
/// Step 1 AI service: cleans raw ASR/subtitle lyrics and extracts structured emotional analysis JSON.
/// </summary>
public class LyricsAnalysisService : ILyricsAnalysisService
{
    private const string PromptFileName = "LyricsAnalysis.system.txt";
    private const int MinimumWordCount = 40;

    private static readonly string[] WhisperHallucinationPhrases =
    {
        "đăng ký kênh", "đăng kí kênh", "nhấn chuông", "bấm chuông",
        "like và share", "like và đăng ký", "hãy subscribe", "please subscribe", "like and subscribe",
        "subscribe cho kênh", "bỏ lỡ những video", "video hấp dẫn", "hẹn gặp lại trong video",
        "cảm ơn các bạn đã đón", "cảm ơn đã xem", "cảm ơn các bạn đã xem", "cảm ơn các bạn đã theo dõi",
        "hẹn gặp lại các bạn", "chúc các bạn nghe nhạc vui vẻ",
        "thanks for watching", "thank you for watching",
        "subtitles by", "subtitled by", "phụ đề bởi", "transcribed by",
        "captioned by", "captioning by", "amara.org", "opensubtitles"
    };

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        AllowTrailingCommas = true,
        ReadCommentHandling = JsonCommentHandling.Skip
    };

    private readonly Kernel _kernel;
    private readonly IPromptService _promptService;
    private readonly ILogger<LyricsAnalysisService> _logger;
    private sealed class InFlightLockEntry
    {
        public readonly SemaphoreSlim Semaphore = new(1, 1);
        public int RefCount;
    }

    private static readonly MemoryCache Step1Cache = new(new MemoryCacheOptions { SizeLimit = 500 });
    private static readonly ConcurrentDictionary<string, InFlightLockEntry> Step1InFlightLocks = new();
    private static readonly object Step1InFlightLocksGate = new();
    internal static int Step1InFlightLockCount => Step1InFlightLocks.Count;
    private static readonly TimeSpan Step1CacheTtl = TimeSpan.FromHours(24);

    public int LastTypoRetryCount { get; private set; }
    public bool LastCacheHit { get; private set; }
    public string LastModelIdUsed { get; private set; } = string.Empty;
    public int LastInputTokens { get; private set; }
    public int LastOutputTokens { get; private set; }
    public string LastTokenSource { get; private set; } = "estimated";
    public double? TemperatureOverride { get; set; }
    public GeminiThinkingConfig? ThinkingConfigOverride { get; set; }
    public int? SeedOverride { get; set; }

    public static void ClearStep1CacheForTest() => Step1Cache.Compact(1.0);

    private static string ComputeStep1CacheKey(string preparedRawLyrics, string systemPrompt, string modelId, string sourceType, string resolvedTitle)
    {
        var promptHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(systemPrompt)));
        var rawInput = $"{preparedRawLyrics}|{promptHash}|{modelId}|{sourceType}|{resolvedTitle}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawInput)));
    }

    private static LyricsAnalysis CloneAnalysis(LyricsAnalysis src) => new()
    {
        Status = src.Status,
        DataReliability = src.DataReliability,
        ReasonIfInsufficient = src.ReasonIfInsufficient,
        Language = src.Language,
        CleanedLyrics = src.CleanedLyrics,
        ChorusNotes = src.ChorusNotes,
        Uncertain = new List<string>(src.Uncertain),
        MainTheme = src.MainTheme,
        CoreMessage = src.CoreMessage,
        EmotionArc = new List<string>(src.EmotionArc),
        NarratorPerspective = src.NarratorPerspective,
        KeyImages = new List<string>(src.KeyImages),
        Contradictions = src.Contradictions.Select(c => new LyricsContradiction { Part = c.Part, Handling = c.Handling }).ToList(),
        InspirationAngle = src.InspirationAngle,
        SourceLyricsRaw = src.SourceLyricsRaw,
        SourceLyricsPrepared = src.SourceLyricsPrepared
    };

    public LyricsAnalysisService(
        Kernel kernel,
        IPromptService promptService,
        ILogger<LyricsAnalysisService> logger)
    {
        _kernel = kernel;
        _promptService = promptService;
        _logger = logger;
    }

    public Task<LyricsAnalysis> AnalyzeLyricsAsync(
        string rawLyrics,
        string? videoTitle = null,
        string? platform = null,
        string? sourceType = null,
        string? confidence = null,
        CancellationToken cancellationToken = default)
        => AnalyzeLyricsAsync(rawLyrics, videoTitle, platform, sourceType, confidence, bypassCache: false, cancellationToken);

    public async Task<LyricsAnalysis> AnalyzeLyricsAsync(
        string rawLyrics,
        string? videoTitle,
        string? platform,
        string? sourceType,
        string? confidence,
        bool bypassCache,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(rawLyrics))
        {
            return new LyricsAnalysis
            {
                Status = "insufficient",
                ReasonIfInsufficient = "Lời bài hát đang trống hoặc không có nội dung."
            };
        }

        // 4a & 4b: Lọc quảng cáo/tài trợ CHỈ với auto_subs (KHÔNG áp cho manual_input), và dùng chung văn bản cho Step 1 lẫn mẫu số wordRatio
        var effectiveRaw = string.Equals(sourceType?.Trim(), "auto_subs", StringComparison.OrdinalIgnoreCase)
            ? FilterSponsorAndAdLines(rawLyrics, out _)
            : rawLyrics;

        // Lọc ảo giác Whisper/ASR (chuỗi lặp liên tiếp, CTA đăng ký kênh...) trước khi gửi Bước 1
        var filteredLyrics = FilterWhisperHallucinations(effectiveRaw);
        var preparedRawLyrics = LyricsExtractionService.PrepareRawLyricsRegexOnly(effectiveRaw);
        var filteredWordCount = CountWords(filteredLyrics);
        if (filteredWordCount < MinimumWordCount)
        {
            _logger.LogInformation(
                "LyricsAnalysis dừng sớm | filteredWords: {WordCount} < {MinWords}",
                filteredWordCount, MinimumWordCount);

            return new LyricsAnalysis
            {
                Status = "insufficient",
                CleanedLyrics = filteredLyrics,
                SourceLyricsRaw = effectiveRaw,
                SourceLyricsPrepared = preparedRawLyrics,
                ReasonIfInsufficient = $"Nội dung sau khi lọc nhiễu và cụm lặp chỉ còn {filteredWordCount} từ (tối thiểu {MinimumWordCount} từ, không tính [?]), không đủ dữ kiện để viết kịch bản podcast."
            };
        }

        var systemPrompt = await _promptService.GetPromptAsync(PromptFileName, cancellationToken);
        var resolvedSourceType = EscapeDelimiterTags(string.IsNullOrWhiteSpace(sourceType) ? "manual_input" : sourceType.Trim());
        var hideTitleForAsr = string.Equals(resolvedSourceType, "auto_subs", StringComparison.OrdinalIgnoreCase) ||
                              string.Equals(resolvedSourceType, "whisper", StringComparison.OrdinalIgnoreCase);
        var resolvedTitle = hideTitleForAsr
            ? "Không rõ"
            : EscapeDelimiterTags(string.IsNullOrWhiteSpace(videoTitle) ? "Không rõ" : videoTitle.Trim());
        var resolvedPlatform = EscapeDelimiterTags(string.IsNullOrWhiteSpace(platform) ? "Không rõ" : platform.Trim());
        var resolvedConfidence = EscapeDelimiterTags(string.IsNullOrWhiteSpace(confidence) ? "high" : confidence.Trim().ToLowerInvariant());
        var safeLyrics = EscapeDelimiterTags(filteredLyrics);

        // 2.1: Đưa toàn bộ dữ liệu không tin cậy (<video_title>, <lyrics>, metadata) vào UserMessage
        var userMessage = $"""
            # INPUT
            - Tiêu đề video: <video_title>{resolvedTitle}</video_title>
            - Nền tảng: {resolvedPlatform}
            - Nguồn trích xuất (source_type): {resolvedSourceType}
            - Độ tin cậy (confidence): {resolvedConfidence}
            - Lyrics thô:
            <lyrics>
            {safeLyrics}
            </lyrics>

            Hãy phân tích dữ liệu lyrics trong UserMessage trên và chỉ trả về duy nhất JSON hợp lệ theo đúng schema trong System Prompt.
            """;

        IChatCompletionService chatService;
        try { chatService = _kernel.GetRequiredService<IChatCompletionService>("step1"); }
        catch { chatService = _kernel.GetRequiredService<IChatCompletionService>(); }
        var modelId = chatService.Attributes.TryGetValue("ModelId", out var mObj) && mObj != null
            ? (mObj.ToString() ?? "unknown")
            : "unknown";
        LastModelIdUsed = modelId;
        LastCacheHit = false;
        LastTypoRetryCount = 0;
        LastInputTokens = 0;
        LastOutputTokens = 0;
        LastTokenSource = "estimated";

        var cacheKey = ComputeStep1CacheKey(preparedRawLyrics, systemPrompt, modelId, resolvedSourceType, resolvedTitle);
        InFlightLockEntry? lockEntry = null;
        bool lockAcquired = false;
        if (!bypassCache)
        {
            if (Step1Cache.TryGetValue(cacheKey, out LyricsAnalysis? cached) && cached != null)
            {
                LastCacheHit = true;
                _logger.LogInformation("Step 1 cache hit | model={ModelId} | key={KeyPrefix}", modelId, cacheKey[..12]);
                return CloneAnalysis(cached);
            }

            lock (Step1InFlightLocksGate)
            {
                lockEntry = Step1InFlightLocks.GetOrAdd(cacheKey, _ => new InFlightLockEntry());
                lockEntry.RefCount++;
            }
            await lockEntry.Semaphore.WaitAsync(cancellationToken);
            lockAcquired = true;
        }

        try
        {
            if (!bypassCache && Step1Cache.TryGetValue(cacheKey, out LyricsAnalysis? cachedAfterWait) && cachedAfterWait != null)
            {
                LastCacheHit = true;
                _logger.LogInformation("Step 1 cache hit (single-flight) | model={ModelId} | key={KeyPrefix}", modelId, cacheKey[..12]);
                return CloneAnalysis(cachedAfterWait);
            }
            var executionSettings = new GeminiPromptExecutionSettings
        {
            MaxTokens = 4096,
            Temperature = TemperatureOverride ?? 0.0,
            ThinkingConfig = ThinkingConfigOverride,
            ExtensionData = new Dictionary<string, object>
            {
                { "maxOutputTokens", 4096 }
            }
        };
        if (SeedOverride.HasValue)
        {
            executionSettings.ExtensionData["seed"] = SeedOverride.Value;
        }

        _logger.LogInformation(
            "Gemini LyricsAnalysis | model={ModelId} | rawLength={RawLength} | hasTitle={HasTitle} | platform={Platform} | source_type={SourceType} | confidence={Confidence}",
            LastModelIdUsed, rawLyrics.Trim().Length, !string.IsNullOrWhiteSpace(videoTitle), resolvedPlatform, resolvedSourceType, resolvedConfidence);

        var chatHistory = new ChatHistory(systemPrompt);
        chatHistory.AddUserMessage(userMessage);

        Exception? lastParseError = null;
        const int maxParseAttempts = 2; // Lần đầu + retry 1 lần nếu JSON parse lỗi hoặc có lỗi chữ Step 1
        bool typoRetryUsed = false;
        LastTypoRetryCount = 0;
        LyricsAnalysis? lastParsedAnalysis = null;
        int initialTypoCount = 0;

        for (int attempt = 1; attempt <= maxParseAttempts + 1; attempt++)
        {
            var rawResponse = await CallGeminiWithTransientRetryAsync(
                chatService,
                chatHistory,
                executionSettings,
                cancellationToken);

            try
            {
                var analysis = ParseAnalysisJson(rawResponse, filteredLyrics);
                analysis.SourceLyricsRaw = effectiveRaw;
                analysis.SourceLyricsPrepared = preparedRawLyrics;
                var uncertainWordRatio = ComputeUncertainWordRatioV1_1(analysis);
                if (uncertainWordRatio > 0.15 || string.Equals(resolvedConfidence, "low", StringComparison.OrdinalIgnoreCase))
                {
                    analysis.KeyImages = new List<string>();
                    analysis.DataReliability = "low";
                }
                else if (uncertainWordRatio > 0.05 || string.Equals(resolvedConfidence, "medium", StringComparison.OrdinalIgnoreCase))
                {
                    if (!string.Equals(analysis.DataReliability, "low", StringComparison.OrdinalIgnoreCase))
                    {
                        analysis.DataReliability = "medium";
                    }
                }
                else if (analysis.DataReliability is not ("high" or "medium" or "low"))
                {
                    analysis.DataReliability = "high";
                }

                lastParsedAnalysis = analysis;
                var step1Issues = InspectAnalysisTextFields(analysis);
                if (attempt == 1)
                {
                    initialTypoCount = step1Issues.Count;
                }

                // A.1 (a): Nếu phát hiện âm tiết bất thường / mảnh chữ cụt trong các trường Step 1 -> retry model 1 lần
                if (step1Issues.Count > 0 && !typoRetryUsed)
                {
                    typoRetryUsed = true;
                    LastTypoRetryCount++;
                    var issueDetails = VietnameseSyllableValidator.FormatTypoIssuesForRetryPrompt(step1Issues);
                    _logger.LogWarning(
                        "Step 1 phát hiện {Count} lỗi chữ/âm tiết ({Details}) — retry Gemini 1 lần.",
                        step1Issues.Count, issueDetails);

                    chatHistory.AddAssistantMessage(rawResponse);
                    chatHistory.AddUserMessage(
                        $"JSON phân tích vừa trả có các từ/âm tiết tiếng Việt lỗi hoặc mảnh chữ cụt sau: {issueDetails}. Hãy sửa đúng chính tả tiếng Việt và trả lại DUY NHẤT JSON object hợp lệ (không giải thích thêm).");
                    continue;
                }

                // A.1 (b): Nếu sau retry vẫn còn lỗi chữ -> sửa cục bộ chắc chắn hoặc xóa cụm lỗi
                int localFixes = 0;
                if (step1Issues.Count > 0)
                {
                    localFixes = ApplyLocalTypoFixesToAnalysis(analysis);
                }

                var finalTypoIssues = InspectAnalysisTextFields(analysis);
                _logger.LogInformation(
                    "Step 1 typo check | initialErrors={Initial} | finalErrors={Final} | localFixes={Fixes}",
                    initialTypoCount, finalTypoIssues.Count, localFixes);
                _logger.LogInformation(
                    "LyricsAnalysis hoàn tất | model={ModelId} | status={Status} | language={Language} | uncertain={UncertainCount} | contradictions={ContradictionCount}",
                    LastModelIdUsed, analysis.Status, analysis.Language, analysis.Uncertain.Count, analysis.Contradictions.Count);
                Step1Cache.Set(cacheKey, CloneAnalysis(analysis), new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = Step1CacheTtl,
                    Size = 1
                });
                return analysis;
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException)
            {
                lastParseError = ex;
                _logger.LogWarning(
                    ex,
                    "Lỗi parse JSON từ Gemini ở bước LyricsAnalysis (lần {Attempt}/{MaxAttempts}).",
                    attempt, maxParseAttempts);

                if (lastParsedAnalysis != null && typoRetryUsed)
                {
                    int localFixes = ApplyLocalTypoFixesToAnalysis(lastParsedAnalysis);
                    var finalTypoIssues = InspectAnalysisTextFields(lastParsedAnalysis);
                    _logger.LogInformation(
                        "Step 1 typo check (fallback sau retry JSON lỗi) | initialErrors={Initial} | finalErrors={Final} | localFixes={Fixes}",
                        initialTypoCount, finalTypoIssues.Count, localFixes);
                    return lastParsedAnalysis;
                }

                if (attempt < maxParseAttempts)
                {
                    chatHistory.AddAssistantMessage(rawResponse);
                    chatHistory.AddUserMessage(
                        "Phản hồi vừa rồi không phải JSON hợp lệ theo schema. Hãy trả lại DUY NHẤT 1 JSON object hợp lệ, không kèm markdown hay lời giải thích.");
                }
                else
                {
                    break;
                }
            }
        }

        throw new InvalidOperationException(
            "Không thể phân tích nội dung lời bài hát lúc này (dữ liệu AI trả về không đúng định dạng). Vui lòng thử lại sau.",
            lastParseError);
        }
        finally
        {
            if (lockEntry != null)
            {
                if (lockAcquired)
                {
                    lockEntry.Semaphore.Release();
                }
                lock (Step1InFlightLocksGate)
                {
                    lockEntry.RefCount--;
                    if (lockEntry.RefCount <= 0)
                    {
                        Step1InFlightLocks.TryRemove(cacheKey, out _);
                        lockEntry.Semaphore.Dispose();
                    }
                }
            }
        }
    }

    private async Task<string> CallGeminiWithTransientRetryAsync(
        IChatCompletionService chatService,
        ChatHistory chatHistory,
        GeminiPromptExecutionSettings executionSettings,
        CancellationToken cancellationToken)
    {
        const int max503Attempts = 3;
        const int max429Retries = 2; // 429: tối đa 2 lần thử lại (5s rồi 15s, hoặc theo Retry-After)
        const int maxTimeoutRetries = 1; // timeout: 1 lần thử lại
        int retries429 = 0;
        int retries503 = 0;
        int retriesTimeout = 0;

        while (true)
        {
            try
            {
                var result = await chatService.GetChatMessageContentAsync(
                    chatHistory,
                    executionSettings,
                    cancellationToken: cancellationToken);

                var content = result.Content?.Trim() ?? string.Empty;
                int inChars = chatHistory.Sum(m => m.Content?.Length ?? 0);
                int estIn = Math.Max(1, (int)Math.Ceiling(inChars / 3.5));
                int estOut = Math.Max(1, (int)Math.Ceiling(content.Length / 3.5));
                var tokenSource = "estimated";
                if (result.Metadata != null)
                {
                    if (result.Metadata.TryGetValue("PromptTokenCount", out var ptObj) && Convert.ToInt32(ptObj) > 0)
                    {
                        estIn = Convert.ToInt32(ptObj);
                        tokenSource = "usage";
                    }
                    if (result.Metadata.TryGetValue("CandidatesTokenCount", out var ctObj) && Convert.ToInt32(ctObj) > 0)
                    {
                        estOut = Convert.ToInt32(ctObj);
                        tokenSource = "usage";
                    }
                    if (tokenSource == "estimated" && result.Metadata.TryGetValue("Usage", out var usageObj) && usageObj != null)
                    {
                        var uType = usageObj.GetType();
                        var inProp = uType.GetProperty("InputTokenCount") ?? uType.GetProperty("PromptTokenCount");
                        var outProp = uType.GetProperty("OutputTokenCount") ?? uType.GetProperty("CandidatesTokenCount");
                        bool gotIn = inProp?.GetValue(usageObj) is int inTok && inTok > 0;
                        bool gotOut = outProp?.GetValue(usageObj) is int outTok && outTok > 0;
                        if (gotIn) estIn = (int)inProp!.GetValue(usageObj)!;
                        if (gotOut) estOut = (int)outProp!.GetValue(usageObj)!;
                        if (gotIn || gotOut) tokenSource = "usage";
                    }
                }
                LastInputTokens += estIn;
                LastOutputTokens += estOut;
                LastTokenSource = tokenSource;
                _logger.LogInformation(
                    "Step 1 tokens | model={ModelId} | inTokens={InTokens} | outTokens={OutTokens} | tokenSource={TokenSource}",
                    LastModelIdUsed, estIn, estOut, tokenSource);

                return content;
            }
            catch (HttpOperationException httpEx)
            {
                if (httpEx.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    LogRateLimitHeadersIfAny(_logger, httpEx, LastModelIdUsed ?? "unknown", "LyricsAnalysis");
                    if (retries429 < max429Retries)
                    {
                        retries429++;
                        var retryAfterSec = ExtractRetryAfterSeconds(httpEx);
                        var delayMs = retryAfterSec.HasValue
                            ? retryAfterSec.Value * 1000
                            : (retries429 == 1 ? 5000 : 15000);
                        _logger.LogWarning(
                            httpEx,
                            "Gemini 429 ở bước LyricsAnalysis, thử lại lần {Retry}/{MaxRetries} sau {DelaySec} giây.",
                            retries429, max429Retries, delayMs / 1000.0);
                        await Task.Delay(delayMs, cancellationToken);
                        continue;
                    }
                }
                else if (httpEx.StatusCode == HttpStatusCode.ServiceUnavailable && retries503 + 1 < max503Attempts)
                {
                    retries503++;
                    var retryAfterSec = ExtractRetryAfterSeconds(httpEx);
                    var delayMs = retryAfterSec.HasValue ? retryAfterSec.Value * 1000 : 2000;
                    _logger.LogWarning(
                        httpEx,
                        "Gemini quá tải ở bước LyricsAnalysis (Status: {StatusCode}), thử lại lần {Attempt}/{MaxAttempts} sau {DelaySec} giây.",
                        httpEx.StatusCode, retries503 + 1, max503Attempts, delayMs / 1000.0);
                    await Task.Delay(delayMs, cancellationToken);
                    continue;
                }

                _logger.LogError(
                    httpEx,
                    "Lỗi SemanticKernel HttpOperationException ở LyricsAnalysisService (StatusCode={StatusCode})",
                    httpEx.StatusCode);
                throw;
            }
            catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
            {
                if (retriesTimeout < maxTimeoutRetries)
                {
                    retriesTimeout++;
                    _logger.LogWarning(ex, "Gemini timeout ở bước LyricsAnalysis, thử lại lần {Retry}/{MaxRetries}.", retriesTimeout, maxTimeoutRetries);
                    await Task.Delay(2000, cancellationToken);
                    continue;
                }
                _logger.LogError(ex, "Gemini timeout ở bước LyricsAnalysis sau {Retries} lần thử lại.", retriesTimeout);
                throw;
            }
        }
    }

    internal static LyricsAnalysis ParseAnalysisJson(string rawResponse)
        => ParseAnalysisJson(rawResponse, null);

    internal static LyricsAnalysis ParseAnalysisJson(string rawResponse, string? sourceLyrics)
    {
        if (string.IsNullOrWhiteSpace(rawResponse))
        {
            throw new InvalidOperationException("Phản hồi phân tích lời bài hát từ AI bị rỗng.");
        }

        var json = ExtractJsonObject(rawResponse);
        // Sửa backslash thoát sai chuẩn JSON từ LLM (ví dụ "\Mai" thay vì "\nMai")
        json = Regex.Replace(json, @"\\(?![""\\/bfnrtu])", @"\\");
        var parsed = JsonSerializer.Deserialize<LyricsAnalysis>(json, JsonOptions);
        if (parsed == null)
        {
            throw new InvalidOperationException("Không thể deserialize JSON phân tích lời bài hát.");
        }

        var normalizedStatus = (parsed.Status ?? string.Empty).Trim().ToLowerInvariant();
        if (normalizedStatus is not ("ok" or "insufficient"))
        {
            throw new InvalidOperationException($"Trạng thái status không hợp lệ: '{parsed.Status}'.");
        }

        parsed.Status = normalizedStatus;
        var rawReliability = (parsed.DataReliability ?? string.Empty).Trim().ToLowerInvariant();
        parsed.DataReliability = rawReliability is "high" or "medium" or "low" ? rawReliability : "high";
        parsed.ReasonIfInsufficient = parsed.ReasonIfInsufficient?.Trim() ?? string.Empty;
        parsed.Language = parsed.Language?.Trim() ?? string.Empty;
        // B.1: Loại bỏ mọi tag chú thích do model tự chèn như [Điệp khúc], [Chorus], [Verse 1]... khỏi cleaned_lyrics
        parsed.CleanedLyrics = StripSectionAnnotations(parsed.CleanedLyrics?.Trim() ?? string.Empty);
        parsed.ChorusNotes = parsed.ChorusNotes?.Trim() ?? string.Empty;
        parsed.MainTheme = parsed.MainTheme?.Trim() ?? string.Empty;
        parsed.CoreMessage = parsed.CoreMessage?.Trim() ?? string.Empty;
        parsed.NarratorPerspective = parsed.NarratorPerspective?.Trim() ?? string.Empty;
        parsed.InspirationAngle = parsed.InspirationAngle?.Trim() ?? string.Empty;

        parsed.Uncertain = (parsed.Uncertain ?? new())
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Select(x => x.Trim())
            .ToList();

        parsed.EmotionArc = (parsed.EmotionArc ?? new())
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Select(x => x.Trim())
            .ToList();

        parsed.Contradictions = (parsed.Contradictions ?? new())
            .Where(c => c != null && (!string.IsNullOrWhiteSpace(c.Part) || !string.IsNullOrWhiteSpace(c.Handling)))
            .Select(c => new LyricsContradiction
            {
                Part = c.Part?.Trim() ?? string.Empty,
                Handling = c.Handling?.Trim() ?? string.Empty
            })
            .ToList();

        // B.1 & B.3: Bảo đảm uncertain nhất quán theo ngôn ngữ của lyrics (không áp dụng validator tiếng Việt lên tiếng Anh/Hàn/Nhật)
        parsed.SourceLyricsRaw = sourceLyrics ?? string.Empty;
        parsed.Uncertain = EnforceUncertainConsistency(parsed.Language, parsed.Uncertain, parsed.CleanedLyrics, sourceLyrics, parsed.Contradictions);

        // B.2 (kiểm tra cấp độ câu): Tuyệt đối không lấy key_images từ bất kỳ câu nào có chứa cụm trong uncertain
        var uncertainSentences = CollectUncertainSentences(parsed.Uncertain, parsed.CleanedLyrics, sourceLyrics);
        parsed.KeyImages = (parsed.KeyImages ?? new())
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Select(x => x.Trim())
            .Where(img => !IsOverlappingUncertain(img, parsed.Uncertain) &&
                          !IsImageInUncertainSentences(img, uncertainSentences))
            .ToList();

        return parsed;
    }

    private static List<string> EnforceUncertainConsistency(
        string language,
        List<string> modelUncertain,
        string cleanedLyrics,
        string? sourceLyrics,
        List<LyricsContradiction> contradictions)
    {
        var merged = new List<string>();
        var seenNorm = new HashSet<string>(StringComparer.Ordinal);
        bool isVietnameseLyrics = IsVietnameseLyricsText(language, cleanedLyrics);

        void AddIfNew(string? candidate)
        {
            if (string.IsNullOrWhiteSpace(candidate)) return;
            var trimmed = candidate.Trim().Trim(',', ';', '.', '"', '\'');
            if (trimmed.Length < 2) return;

            var norm = NormalizeForComparison(trimmed.Replace("[?]", " "));
            if (string.IsNullOrWhiteSpace(norm)) return;

            if (seenNorm.Add(norm))
            {
                merged.Add(trimmed);
            }
        }

        foreach (var item in modelUncertain)
        {
            // B.3 & C.1: Loại bỏ cụm tiếng Anh/Hàn/Nhật hợp lệ không chứa [?] (kể cả đoạn rap/hát tiếng Anh trong bài song ngữ)
            if (!item.Contains("[?]", StringComparison.Ordinal) &&
                ((!isVietnameseLyrics && IsValidNonVietnamesePhrase(item)) ||
                 VietnameseSyllableValidator.IsValidEnglishLineOrPhrase(item)))
            {
                continue;
            }
            AddIfNew(item);
        }

        // 1. Mọi phần bị gắn "nghi sai do nhận dạng" trong contradictions phải có mặt trong uncertain
        foreach (var c in contradictions)
        {
            if (c.Handling.Contains("nghi sai", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(c.Part))
            {
                AddIfNew(c.Part);
            }
        }

        // 2. Gom các cụm có đánh dấu [?] (mọi ngôn ngữ) và chỉ chạy kiểm tra OOV/ASR tiếng Việt trên từng dòng có đa số token tiếng Việt
        foreach (var text in new[] { sourceLyrics, cleanedLyrics })
        {
            if (string.IsNullOrWhiteSpace(text)) continue;

            if (isVietnameseLyrics)
            {
                var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
                foreach (var line in lines)
                {
                    if (!VietnameseSyllableValidator.ShouldRunVietnameseOovOnLine(line))
                    {
                        continue;
                    }

                    foreach (var phrase in VietnameseSyllableValidator.ExtractSuspiciousPhrases(line))
                    {
                        AddIfNew(phrase);
                    }

                    // Bắt cụm ghép từ ASR lỗi ngữ pháp thiếu danh từ trung tâm (ví dụ "từng ánh xa lìa")
                    foreach (Match m in Regex.Matches(
                        line,
                        @"\btừng\s+ánh\s+(?!mắt\b|nắng\b|sáng\b|trăng\b|đèn\b|nhìn\b|lửa\b|sao\b|chiều\b|hoàng\b|bình\b|bạc\b|vàng\b|đỏ\b|tím\b|xanh\b|hồng\b|mây\b)\p{L}+(?:\s+\p{L}+)?\b",
                        RegexOptions.IgnoreCase))
                    {
                        AddIfNew(m.Value);
                    }
                }
            }

            // Cụm đánh dấu [?] trong lời gốc (áp dụng cho mọi ngôn ngữ)
            foreach (Match m in Regex.Matches(text, @"([^\r\n.,;!?]{2,50}\[\?\][^\r\n.,;!?]{0,20}|\[\?\])"))
            {
                AddIfNew(m.Value);
            }
        }

        return merged;
    }

    private static bool IsVietnameseLyricsText(string? language, string? cleanedLyrics)
    {
        if (!string.IsNullOrWhiteSpace(language))
        {
            if (language.Contains("viet", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(language.Trim(), "vi", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            // Nếu đã xác định rõ ngôn ngữ khác (en, ko, ja...) trừ phi lời gốc thực sự chứa chữ Việt có dấu riêng
            if (Regex.Matches(cleanedLyrics ?? string.Empty, @"[đĐăâêôơưĂÂÊÔƠƯ]").Count < 2)
            {
                return false;
            }
        }

        return Regex.Matches(cleanedLyrics ?? string.Empty, @"[đĐăâêôơưĂÂÊÔƠƯ]").Count >= 2;
    }

    private static bool IsValidNonVietnamesePhrase(string? phrase)
    {
        if (string.IsNullOrWhiteSpace(phrase)) return false;
        if (phrase.Contains("[?]", StringComparison.Ordinal)) return false;

        var tokens = Regex.Split(phrase.Trim(), @"\s+")
            .Select(t => Regex.Replace(t, @"^[\p{P}\p{S}]+|[\p{P}\p{S}]+$", string.Empty))
            .Where(t => t.Length > 0)
            .ToList();
        if (tokens.Count == 0) return false;

        foreach (var tok in tokens)
        {
            // Số nguyên hoặc Hangul (Hàn) hoặc Kana/CJK (Nhật/Trung)
            if (Regex.IsMatch(tok, @"^[\p{N}\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+$"))
            {
                continue;
            }

            // Từ Latinh (tiếng Anh / châu Âu) hợp lệ: tối đa 24 ký tự, từ >= 3 chữ cái cần có ít nhất 1 nguyên âm
            if (Regex.IsMatch(tok, @"^[A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,24}$"))
            {
                var lettersOnly = tok.Replace("'", string.Empty).Replace("’", string.Empty).Replace("-", string.Empty);
                if (lettersOnly.Length >= 3 && !Regex.IsMatch(lettersOnly, @"[aeiouyAEIOUYÀ-ÖØ-öø-ÿ]"))
                {
                    return false;
                }
                continue;
            }

            return false;
        }

        return true;
    }

    private static List<string> CollectUncertainSentences(
        List<string> uncertainItems,
        string cleanedLyrics,
        string? sourceLyrics)
    {
        var sentences = new List<string>();
        foreach (var text in new[] { cleanedLyrics, sourceLyrics })
        {
            if (string.IsNullOrWhiteSpace(text)) continue;
            foreach (var s in Regex.Split(text, @"(?<=[\.\!\?])\s+|\r?\n+"))
            {
                var trimmed = s.Trim();
                if (!string.IsNullOrEmpty(trimmed))
                {
                    sentences.Add(trimmed);
                }
            }
        }

        var matchedSentences = new List<string>();
        foreach (var sentence in sentences)
        {
            if (sentence.Contains("[?]", StringComparison.Ordinal))
            {
                matchedSentences.Add(NormalizeForComparison(sentence.Replace("[?]", " ")));
                continue;
            }

            if (uncertainItems.Count == 0) continue;
            var normSentence = NormalizeForComparison(sentence);
            if (string.IsNullOrEmpty(normSentence)) continue;

            var sentenceWords = normSentence.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            bool hasUncertain = false;

            foreach (var unc in uncertainItems)
            {
                var normUnc = NormalizeForComparison(unc.Replace("[?]", " "));
                if (string.IsNullOrEmpty(normUnc)) continue;

                if (normSentence.Contains(normUnc, StringComparison.Ordinal))
                {
                    hasUncertain = true;
                    break;
                }

                var uncWords = normUnc.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (uncWords.Length >= 2 && sentenceWords.Length >= 2)
                {
                    for (int i = 0; i <= uncWords.Length - 2; i++)
                    {
                        var bigram = $"{uncWords[i]} {uncWords[i + 1]}";
                        if (normSentence.Contains(bigram, StringComparison.Ordinal))
                        {
                            hasUncertain = true;
                            break;
                        }
                    }
                    if (hasUncertain) break;
                }
            }

            if (hasUncertain)
            {
                matchedSentences.Add(normSentence);
            }
        }

        return matchedSentences.Distinct(StringComparer.Ordinal).ToList();
    }

    private static bool IsImageInUncertainSentences(string keyImage, List<string> normalizedUncertainSentences)
    {
        if (string.IsNullOrWhiteSpace(keyImage) || normalizedUncertainSentences.Count == 0)
        {
            return false;
        }

        var normImg = NormalizeForComparison(keyImage);
        if (string.IsNullOrEmpty(normImg)) return false;

        var imgWords = normImg.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        foreach (var normSentence in normalizedUncertainSentences)
        {
            if (normSentence.Contains(normImg, StringComparison.Ordinal))
            {
                return true;
            }

            if (imgWords.Length >= 2)
            {
                for (int i = 0; i <= imgWords.Length - 2; i++)
                {
                    var bigram = $"{imgWords[i]} {imgWords[i + 1]}";
                    if (normSentence.Contains(bigram, StringComparison.Ordinal))
                    {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    public static double ComputeUncertainLineRatio(LyricsAnalysis analysis)
    {
        if (analysis == null) return 0.0;
        var lines = (analysis.CleanedLyrics ?? string.Empty)
            .Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .ToList();
        if (lines.Count == 0)
        {
            return analysis.Uncertain.Count > 0 ? 1.0 : 0.0;
        }

        var normalizedUncertain = analysis.Uncertain
            .Select(u => NormalizeForComparison(u.Replace("[?]", " ")))
            .Where(u => u.Length >= 2)
            .Select(u => u.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .Where(arr => arr.Length > 0)
            .ToList();

        int uncertainLineCount = 0;
        foreach (var line in lines)
        {
            if (line.Contains("[?]", StringComparison.Ordinal))
            {
                uncertainLineCount++;
                continue;
            }

            var lineWords = NormalizeForComparison(line).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (lineWords.Length == 0) continue;

            var normLine = string.Join(' ', lineWords);
            bool matched = normalizedUncertain.Any(uWords =>
            {
                if (uWords.Length <= lineWords.Length)
                {
                    return ContainsTokenSequence(lineWords, uWords);
                }

                var normUnc = string.Join(' ', uWords);
                return lineWords.Length >= 2 && ContainsTokenSequence(uWords, lineWords) && normUnc.Contains(normLine, StringComparison.Ordinal);
            });
            if (matched)
            {
                uncertainLineCount++;
            }
        }

        return uncertainLineCount / (double)lines.Count;
    }

    private static bool ContainsTokenSequence(string[] haystack, string[] needle)
    {
        if (needle.Length == 0 || needle.Length > haystack.Length) return false;
        for (int i = 0; i <= haystack.Length - needle.Length; i++)
        {
            bool seqMatch = true;
            for (int j = 0; j < needle.Length; j++)
            {
                if (!string.Equals(haystack[i + j], needle[j], StringComparison.Ordinal))
                {
                    seqMatch = false;
                    break;
                }
            }
            if (seqMatch) return true;
        }
        return false;
    }

    public static double ComputeUncertainWordRatio(LyricsAnalysis analysis)
    {
        if (analysis == null || string.IsNullOrWhiteSpace(analysis.CleanedLyrics))
        {
            return 0.0;
        }

        var flatTokens = new List<(string Word, bool MarkFromBracket)>();
        var clauses = Regex.Split(analysis.CleanedLyrics, @"[\r\n,.;!?]+")
            .Select(c => c.Trim())
            .Where(c => c.Length > 0);

        foreach (var clause in clauses)
        {
            bool clauseHasBracket = clause.Contains("[?]", StringComparison.Ordinal);
            var words = NormalizeForComparison(clause.Replace("[?]", " ", StringComparison.Ordinal))
                .Split(' ', StringSplitOptions.RemoveEmptyEntries);
            foreach (var w in words)
            {
                flatTokens.Add((w, clauseHasBracket && words.Length <= 16));
            }
        }

        int totalWords = flatTokens.Count;
        if (totalWords == 0)
        {
            return analysis.Uncertain.Count > 0 ? 1.0 : 0.0;
        }

        var normalizedUncertainPhrases = analysis.Uncertain
            .Select(u => NormalizeForComparison(u.Replace("[?]", " ", StringComparison.Ordinal)))
            .Where(u => u.Length >= 2)
            .Select(u => u.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .Where(arr => arr.Length > 0)
            .ToList();

        var marked = new bool[totalWords];
        for (int i = 0; i < totalWords; i++)
        {
            if (flatTokens[i].MarkFromBracket)
            {
                marked[i] = true;
            }
        }

        foreach (var uncWords in normalizedUncertainPhrases)
        {
            if (uncWords.Length > totalWords) continue;

            for (int i = 0; i <= totalWords - uncWords.Length; i++)
            {
                bool seqMatch = true;
                for (int j = 0; j < uncWords.Length; j++)
                {
                    if (!string.Equals(flatTokens[i + j].Word, uncWords[j], StringComparison.Ordinal))
                    {
                        seqMatch = false;
                        break;
                    }
                }

                if (seqMatch)
                {
                    for (int j = 0; j < uncWords.Length; j++)
                    {
                        marked[i + j] = true;
                    }
                }
            }
        }

        int uncertainWords = 0;
        for (int i = 0; i < marked.Length; i++)
        {
            if (marked[i]) uncertainWords++;
        }

        return uncertainWords / (double)totalWords;
    }

    public static string GetPreparedRawBasis(LyricsAnalysis analysis)
    {
        if (analysis == null) return string.Empty;
        return !string.IsNullOrWhiteSpace(analysis.SourceLyricsPrepared)
            ? analysis.SourceLyricsPrepared
            : (!string.IsNullOrWhiteSpace(analysis.SourceLyricsRaw)
                ? LyricsExtractionService.PrepareRawLyricsRegexOnly(analysis.SourceLyricsRaw)
                : LyricsExtractionService.PrepareRawLyricsRegexOnly(analysis.CleanedLyrics ?? string.Empty));
    }

    public static double ComputeUncertainWordRatioV1(LyricsAnalysis analysis)
        => ComputeUncertainWordRatioRawCore(analysis, countAllNonOverlapping: false, maxWordsPerPhrase: 5);

    public static double ComputeUncertainWordRatioV1_1(LyricsAnalysis analysis)
        => ComputeUncertainWordRatioRawCore(analysis, countAllNonOverlapping: true, maxWordsPerPhrase: int.MaxValue);

    private static double ComputeUncertainWordRatioRawCore(
        LyricsAnalysis analysis,
        bool countAllNonOverlapping,
        int maxWordsPerPhrase)
    {
        if (analysis == null)
        {
            return 0.0;
        }

        // B.1: Mẫu số là số từ của lyrics_raw đã chuẩn hóa regex (PrepareRawLyricsRegexOnly), không dùng cleaned_lyrics
        var rawBasis = GetPreparedRawBasis(analysis);

        if (string.IsNullOrWhiteSpace(rawBasis))
        {
            return 0.0;
        }

        var rawTokens = new List<string>();
        var bracketClauses = new List<(int StartIdx, int Length, string NormClause)>();
        var clauses = Regex.Split(rawBasis, @"[\r\n,.;!?]+")
            .Select(c => c.Trim())
            .Where(c => c.Length > 0);

        foreach (var clause in clauses)
        {
            bool clauseHasBracket = clause.Contains("[?]", StringComparison.Ordinal);
            var words = NormalizeForComparison(clause.Replace("[?]", " ", StringComparison.Ordinal))
                .Split(' ', StringSplitOptions.RemoveEmptyEntries);
            int start = rawTokens.Count;
            foreach (var w in words)
            {
                rawTokens.Add(w);
            }
            if (clauseHasBracket && words.Length > 0 && words.Length <= 16)
            {
                bracketClauses.Add((start, words.Length, string.Join(' ', words)));
            }
        }

        int totalWords = rawTokens.Count;
        if (totalWords == 0)
        {
            return analysis.Uncertain.Count > 0 ? 1.0 : 0.0;
        }

        var seenPhrases = new HashSet<string>(StringComparer.Ordinal);
        var uniqueUncertainPhrases = new List<string[]>();
        foreach (var rawUnc in analysis.Uncertain)
        {
            var normUnc = NormalizeForComparison(rawUnc.Replace("[?]", " ", StringComparison.Ordinal));
            if (normUnc.Length < 2) continue;
            var uncWords = normUnc.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (uncWords.Length == 0) continue;
            var key = string.Join(' ', uncWords);
            if (seenPhrases.Add(key))
            {
                uniqueUncertainPhrases.Add(uncWords);
            }
        }

        if (countAllNonOverlapping)
        {
            // A.1 (v1.1): Sắp xếp cụm dài đến ngắn để khớp mọi vị trí không chồng lấn
            uniqueUncertainPhrases = uniqueUncertainPhrases
                .OrderByDescending(u => u.Length)
                .ThenByDescending(u => string.Join(' ', u).Length)
                .ToList();
        }

        var marked = new bool[totalWords];
        foreach (var uncWords in uniqueUncertainPhrases)
        {
            if (uncWords.Length > totalWords) continue;

            for (int i = 0; i <= totalWords - uncWords.Length; i++)
            {
                if (countAllNonOverlapping)
                {
                    bool overlaps = false;
                    for (int j = 0; j < uncWords.Length; j++)
                    {
                        if (marked[i + j])
                        {
                            overlaps = true;
                            break;
                        }
                    }
                    if (overlaps) continue;
                }

                bool seqMatch = true;
                for (int j = 0; j < uncWords.Length; j++)
                {
                    if (!string.Equals(rawTokens[i + j], uncWords[j], StringComparison.Ordinal))
                    {
                        seqMatch = false;
                        break;
                    }
                }

                if (seqMatch)
                {
                    int limit = Math.Min(uncWords.Length, maxWordsPerPhrase);
                    for (int j = 0; j < limit; j++)
                    {
                        marked[i + j] = true;
                    }

                    if (!countAllNonOverlapping)
                    {
                        // v1: Chỉ đếm 1 lần dù xuất hiện nhiều lần ở điệp khúc
                        break;
                    }
                    i += uncWords.Length - 1;
                }
            }
        }

        var seenBracketClauses = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (startIdx, length, normClause) in bracketClauses)
        {
            if (!countAllNonOverlapping && !seenBracketClauses.Add(normClause)) continue;
            bool anyMarked = false;
            for (int j = 0; j < length; j++)
            {
                if (marked[startIdx + j])
                {
                    anyMarked = true;
                    break;
                }
            }
            if (!anyMarked)
            {
                int limit = Math.Min(length, maxWordsPerPhrase);
                for (int j = 0; j < limit; j++)
                {
                    marked[startIdx + j] = true;
                }
            }
        }

        int uncertainWords = 0;
        for (int i = 0; i < marked.Length; i++)
        {
            if (marked[i]) uncertainWords++;
        }

        return uncertainWords / (double)totalWords;
    }

    public static (double LineRatio, double LineWordRatio, int FlaggedLines, int TotalLines, int FlaggedWords, int TotalWords, bool[] LineFlags)
        ComputeUncertainLineMetricsRaw(LyricsAnalysis analysis)
    {
        var rawBasis = GetPreparedRawBasis(analysis);
        var rawLines = rawBasis.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .ToList();

        if (rawLines.Count == 0)
        {
            return (0.0, 0.0, 0, 0, 0, 0, Array.Empty<bool>());
        }

        var normUncList = (analysis?.Uncertain ?? new List<string>())
            .Select(u => NormalizeForComparison(u.Replace("[?]", " ", StringComparison.Ordinal)))
            .Where(u => u.Length >= 2)
            .Select(u => u.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .Where(arr => arr.Length > 0)
            .ToList();

        var flags = new bool[rawLines.Count];
        int flaggedLines = 0, flaggedWords = 0, totalWords = 0;

        for (int li = 0; li < rawLines.Count; li++)
        {
            var line = rawLines[li];
            var words = NormalizeForComparison(line.Replace("[?]", " ", StringComparison.Ordinal))
                .Split(' ', StringSplitOptions.RemoveEmptyEntries);
            int wCount = words.Length;
            totalWords += wCount;

            bool isFlagged = line.Contains("[?]", StringComparison.Ordinal);
            if (!isFlagged && words.Length > 0)
            {
                foreach (var uncWords in normUncList)
                {
                    if (uncWords.Length <= words.Length && ContainsTokenSequence(words, uncWords))
                    {
                        isFlagged = true;
                        break;
                    }
                    if (words.Length >= 2 && uncWords.Length > words.Length && ContainsTokenSequence(uncWords, words))
                    {
                        isFlagged = true;
                        break;
                    }
                }
            }

            flags[li] = isFlagged;
            if (isFlagged)
            {
                flaggedLines++;
                flaggedWords += wCount;
            }
        }

        double lineRatio = flaggedLines / (double)rawLines.Count;
        double lineWordRatio = totalWords > 0 ? flaggedWords / (double)totalWords : 0.0;
        return (lineRatio, lineWordRatio, flaggedLines, rawLines.Count, flaggedWords, totalWords, flags);
    }

    public static List<FlaggedLyricsLineDto> GetFlaggedLinesForGate(LyricsAnalysis analysis, int maxLines = 40)
    {
        var result = new List<FlaggedLyricsLineDto>();
        var rawBasis = GetPreparedRawBasis(analysis);
        var rawLines = rawBasis.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .ToList();
        if (rawLines.Count == 0) return result;

        var (_, _, _, _, _, _, flags) = ComputeUncertainLineMetricsRaw(analysis);
        for (int i = 0; i < rawLines.Count && i < flags.Length; i++)
        {
            if (flags[i])
            {
                result.Add(new FlaggedLyricsLineDto(i + 1, rawLines[i], "suspect"));
                if (result.Count >= maxLines) break;
            }
        }
        return result;
    }

    public static double ComputeSubRatio(LyricsAnalysis analysis)
    {
        if (analysis == null) return 0.0;
        var rawBasis = GetPreparedRawBasis(analysis);
        var rawTokens = NormalizeForComparison(rawBasis.Replace("[?]", " ", StringComparison.Ordinal))
            .Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var cleanedTokens = NormalizeForComparison((analysis.CleanedLyrics ?? string.Empty).Replace("[?]", " ", StringComparison.Ordinal))
            .Split(' ', StringSplitOptions.RemoveEmptyEntries);

        if (cleanedTokens.Length == 0)
        {
            return rawTokens.Length > 0 ? 1.0 : 0.0;
        }
        if (rawTokens.Length == 0)
        {
            return 1.0;
        }

        int m = cleanedTokens.Length, n = rawTokens.Length;
        var prev = new int[n + 1];
        var curr = new int[n + 1];
        for (int i = 1; i <= m; i++)
        {
            for (int j = 1; j <= n; j++)
            {
                curr[j] = string.Equals(cleanedTokens[i - 1], rawTokens[j - 1], StringComparison.Ordinal)
                    ? prev[j - 1] + 1
                    : Math.Max(prev[j], curr[j - 1]);
            }
            (prev, curr) = (curr, prev);
            Array.Clear(curr, 0, curr.Length);
        }

        int lcsLen = prev[n];
        return 1.0 - (lcsLen / (double)m);
    }

    public static string NormalizeForComparison(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var clean = Regex.Replace(text.Trim().Normalize(NormalizationForm.FormC).ToLowerInvariant(), @"[\p{P}\p{S}]+", " ");
        return Regex.Replace(clean, @"\s+", " ").Trim();
    }

    public static List<TextTypoIssue> InspectAnalysisTextFields(LyricsAnalysis analysis)
    {
        var combined = new List<string>();
        if (!string.IsNullOrWhiteSpace(analysis.MainTheme)) combined.Add(analysis.MainTheme);
        if (!string.IsNullOrWhiteSpace(analysis.CoreMessage)) combined.Add(analysis.CoreMessage);
        if (!string.IsNullOrWhiteSpace(analysis.ChorusNotes)) combined.Add(analysis.ChorusNotes);
        if (!string.IsNullOrWhiteSpace(analysis.InspirationAngle)) combined.Add(analysis.InspirationAngle);
        if (!string.IsNullOrWhiteSpace(analysis.NarratorPerspective)) combined.Add(analysis.NarratorPerspective);
        combined.AddRange(analysis.EmotionArc);
        if (IsVietnameseLyricsText(analysis.Language, analysis.CleanedLyrics))
        {
            combined.AddRange(analysis.KeyImages);
        }
        foreach (var c in analysis.Contradictions)
        {
            if (!string.IsNullOrWhiteSpace(c.Handling)) combined.Add(c.Handling);
        }

        if (combined.Count == 0) return new List<TextTypoIssue>();
        var joined = string.Join(" | ", combined);

        // Chỉ quét lỗi âm tiết tiếng Việt nếu đầu ra Step 1 là tiếng Việt hoặc chứa dấu tiếng Việt
        var isVietnamese = analysis.Language.Contains("viet", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(analysis.Language.Trim(), "vi", StringComparison.OrdinalIgnoreCase) ||
                           joined.Any(ch => ch == 'đ' || ch == 'Đ' || ch is (>= '\u00C0' and <= '\u01B0') or (>= '\u1EA0' and <= '\u1EF9'));
        if (!isVietnamese) return new List<TextTypoIssue>();

        var allowedQuotedTokens = VietnameseSyllableValidator.ExtractWordTokens(analysis.SourceLyricsRaw, analysis.CleanedLyrics);
        return VietnameseSyllableValidator.InspectVietnameseText(joined, allowedQuotedTokens);
    }

    public static int ApplyLocalTypoFixesToAnalysis(LyricsAnalysis analysis)
    {
        int totalFixes = 0;

        string FixField(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return value;
            var fixedText = VietnameseSyllableValidator.ApplyLocalTypoFixesOrRemoveBrokenSentences(
                value, out int fixes, out int removed);
            totalFixes += fixes + removed;
            return fixedText;
        }

        analysis.MainTheme = FixField(analysis.MainTheme);
        analysis.CoreMessage = FixField(analysis.CoreMessage);
        analysis.ChorusNotes = FixField(analysis.ChorusNotes);
        analysis.InspirationAngle = FixField(analysis.InspirationAngle);
        analysis.NarratorPerspective = FixField(analysis.NarratorPerspective);

        analysis.EmotionArc = analysis.EmotionArc
            .Select(FixField)
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .ToList();

        analysis.KeyImages = analysis.KeyImages
            .Select(FixField)
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .ToList();

        foreach (var c in analysis.Contradictions)
        {
            c.Handling = FixField(c.Handling);
        }

        return totalFixes;
    }

    private static string StripSectionAnnotations(string lyrics)
    {
        if (string.IsNullOrWhiteSpace(lyrics)) return string.Empty;

        // Cấm chèn [Điệp khúc], [Chorus], [Verse 1], [Bridge], [Pre-Chorus], [Outro], (Điệp khúc)...
        var stripped = Regex.Replace(
            lyrics,
            @"(?:\[(?:điệp\s*khúc|chorus|verse\s*\d*|bridge|intro|outro|pre-?chorus|hook|lời\s*\d*|đoạn\s*\d*)[^\]]*\]|\((?:điệp\s*khúc|chorus|verse\s*\d*)[^\)]*\))",
            string.Empty,
            RegexOptions.IgnoreCase);

        stripped = Regex.Replace(stripped, @"[ \t]+([.,;!?])", "$1");
        stripped = Regex.Replace(stripped, @"[ \t]{2,}", " ");
        return Regex.Replace(stripped, @"(\r?\n){3,}", "\n\n").Trim();
    }

    internal static bool IsOverlappingUncertain(string keyImage, List<string> uncertainItems)
    {
        if (string.IsNullOrWhiteSpace(keyImage) || uncertainItems.Count == 0)
        {
            return false;
        }

        var normalizedImg = Regex.Replace(keyImage.Trim().ToLowerInvariant(), @"[\p{P}]+", " ").Trim();
        var imgWords = Regex.Matches(normalizedImg, @"[\p{L}\p{N}]+").Select(m => m.Value).ToList();

        foreach (var rawUncertain in uncertainItems)
        {
            var normalizedUnc = Regex.Replace(rawUncertain.Trim().ToLowerInvariant(), @"[\p{P}]+", " ").Trim();
            if (string.IsNullOrEmpty(normalizedUnc)) continue;

            if (normalizedImg.Contains(normalizedUnc, StringComparison.Ordinal) ||
                normalizedUnc.Contains(normalizedImg, StringComparison.Ordinal))
            {
                return true;
            }

            // Kiểm tra giao nhau từ 2 từ liên tiếp trở lên (vd key_image="cơn mưa của đồng hoang", uncertain="của đồng hoang...")
            if (imgWords.Count >= 2)
            {
                var uncWords = Regex.Matches(normalizedUnc, @"[\p{L}\p{N}]+").Select(m => m.Value).ToList();
                for (int i = 0; i <= imgWords.Count - 2; i++)
                {
                    var bigram = $"{imgWords[i]} {imgWords[i + 1]}";
                    var uncJoined = string.Join(" ", uncWords);
                    if (uncJoined.Contains(bigram, StringComparison.Ordinal))
                    {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    private static string ExtractJsonObject(string raw)
    {
        var trimmed = raw.Trim();

        if (trimmed.StartsWith("```", StringComparison.Ordinal))
        {
            var firstNewLine = trimmed.IndexOf('\n');
            if (firstNewLine >= 0)
            {
                trimmed = trimmed[(firstNewLine + 1)..];
            }

            var closingFence = trimmed.LastIndexOf("```", StringComparison.Ordinal);
            if (closingFence >= 0)
            {
                trimmed = trimmed[..closingFence];
            }

            trimmed = trimmed.Trim();
        }

        var firstBrace = trimmed.IndexOf('{');
        var lastBrace = trimmed.LastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace)
        {
            return trimmed[firstBrace..(lastBrace + 1)];
        }

        return trimmed;
    }

    public static string FilterWhisperHallucinations(string rawLyrics)
    {
        if (string.IsNullOrWhiteSpace(rawLyrics))
        {
            return string.Empty;
        }

        var normalized = rawLyrics.Replace("\r\n", "\n").Replace('\r', '\n');

        // Thu gọn chuỗi từ/cụm từ lặp liên tiếp bất thường do Whisper (4+ lần liên tiếp)
        normalized = Regex.Replace(
            normalized,
            @"\b((?:[\p{L}\p{N}]+[\s,;.!?]+){1,4}?)\1{3,}",
            match => match.Groups[1].Value.Trim(),
            RegexOptions.IgnoreCase);
        normalized = Regex.Replace(
            normalized,
            @"\b([\p{L}\p{N}]+)(?:[\s,;.!?]+\1){3,}\b",
            "$1",
            RegexOptions.IgnoreCase);

        var lines = normalized.Split('\n');
        var keptLines = new List<string>(lines.Length);
        string? prevNonEmpty = null;
        int consecutiveRepeatCount = 0;

        foreach (var rawLine in lines)
        {
            var trimmed = StripInlineArtifacts(rawLine.Trim());
            if (string.IsNullOrEmpty(trimmed))
            {
                if (keptLines.Count > 0 && keptLines[^1] != string.Empty)
                {
                    keptLines.Add(string.Empty);
                }
                continue;
            }

            if (IsHallucinationLine(trimmed))
            {
                continue;
            }

            if (prevNonEmpty != null && string.Equals(trimmed, prevNonEmpty, StringComparison.OrdinalIgnoreCase))
            {
                consecutiveRepeatCount++;
                // Giữ tối đa 1 lần cho các dòng lặp liên tiếp bất thường
                if (consecutiveRepeatCount >= 2)
                {
                    continue;
                }
            }
            else
            {
                prevNonEmpty = trimmed;
                consecutiveRepeatCount = 1;
            }

            keptLines.Add(trimmed);
        }

        return string.Join(Environment.NewLine, keptLines).Trim();
    }

    internal static string StripInlineArtifacts(string line)
    {
        if (string.IsNullOrWhiteSpace(line)) return string.Empty;

        // Xóa [Music], [Âm nhạc], (music), *Nhạc*, *Music*, nốt nhạc ♪♫ nhưng giữ nguyên [?]
        var cleaned = Regex.Replace(line, @"\[(?!\?\])(?:nhạc|âm\s*nhạc|music|instrumental|applause|tiếng[^\]]{0,30})\]|\((?:nhạc|âm\s*nhạc|music|instrumental|applause)\)", string.Empty, RegexOptions.IgnoreCase);
        cleaned = Regex.Replace(cleaned, @"\*(?:nhạc|âm\s*nhạc|music|instrumental|applause|tiếng[^\*]{0,30})\*", string.Empty, RegexOptions.IgnoreCase);
        cleaned = Regex.Replace(cleaned, @"[♪♫♩♬]+~?", string.Empty);
        return Regex.Replace(cleaned, @"[ \t]{2,}", " ").Trim();
    }

    public static int CountWords(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return 0;
        }

        // Đảm bảo ký hiệu [?] KHÔNG bao giờ được tính là từ hợp lệ
        var withoutMarkers = text.Replace("[?]", " ", StringComparison.Ordinal);
        if (string.IsNullOrWhiteSpace(withoutMarkers))
        {
            return 0;
        }

        var cjkCount = Regex.Matches(withoutMarkers, @"[\p{IsHiragana}\p{IsKatakana}\p{IsCJKUnifiedIdeographs}]").Count;
        var withoutCjk = Regex.Replace(withoutMarkers, @"[\p{IsHiragana}\p{IsKatakana}\p{IsCJKUnifiedIdeographs}]", " ");
        var latinAndHangulWordCount = Regex.Matches(withoutCjk, @"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*").Count;
        return cjkCount + latinAndHangulWordCount;
    }

    private static readonly HashSet<string> ExactThankYouPhrases = new(StringComparer.OrdinalIgnoreCase)
    {
        "cảm ơn các bạn", "cảm ơn bạn", "cảm ơn", "cảm ơn quý vị",
        "thank you", "thank you very much", "nhạc", "âm nhạc", "music", "instrumental"
    };

    internal static bool IsHallucinationLine(string line)
    {
        var trimmed = line.Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
        {
            return true;
        }

        var lower = trimmed.ToLowerInvariant();
        var withoutPunct = lower.TrimEnd('.', '!', ',', ';', ':', ' ');
        if (ExactThankYouPhrases.Contains(withoutPunct))
        {
            return true;
        }

        foreach (var phrase in WhisperHallucinationPhrases)
        {
            if (lower.Contains(phrase, StringComparison.Ordinal))
            {
                return true;
            }
        }

        // F.1: Bắt thêm biến thể ảo giác tiếng Anh phổ biến của Whisper (dù bị luật song ngữ bỏ qua OOV)
        if (Regex.IsMatch(lower, @"\b(?:thank(?:s|\s+you)(?:\s+\w+){0,3}\s+for\s+(?:watching|listening|viewing)|(?:subtitles?|captions?|transcribed|captioned)\s+by\b|subscribe\s+(?:to|now|for\s+more)|like\s*,?\s*(?:comment|share)\s*(?:,?\s*and)?\s*subscribe|see\s+you\s+(?:in\s+the\s+next|soon))\b"))
        {
            return true;
        }

        // Bỏ qua dòng chỉ chứa ký hiệu/tag âm thanh kiểu [âm nhạc], (music), *Nhạc*, ♪~
        if ((trimmed.StartsWith('[') && trimmed.EndsWith(']') && !string.Equals(trimmed, "[?]", StringComparison.Ordinal)) ||
            (trimmed.StartsWith('(') && trimmed.EndsWith(')')) ||
            (trimmed.Length >= 3 && trimmed.StartsWith('*') && trimmed.EndsWith('*')) ||
            Regex.IsMatch(trimmed, @"^[♪♫♩♬~\s]+$"))
        {
            return true;
        }

        return false;
    }

    public static string FilterSponsorAndAdLines(string text, out int removedCount)
    {
        removedCount = 0;
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;

        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var kept = new List<string>(lines.Length);
        foreach (var line in lines)
        {
            var trimmed = line.Trim();
            if (trimmed.Length > 0 && IsSponsorOrAdLine(trimmed))
            {
                removedCount++;
                continue;
            }
            kept.Add(line);
        }
        return string.Join(Environment.NewLine, kept).Trim();
    }

    internal static bool IsSponsorOrAdLine(string line)
    {
        if (string.IsNullOrWhiteSpace(line)) return false;
        var lower = line.Trim().ToLowerInvariant();
        return Regex.IsMatch(lower,
            @"\b(?:tài\s+trợ|hân\s+hạnh|đăng\s+ký\s+kênh|link\s+bên\s+dưới|liên\s+hệ\s+quảng\s+cáo|trợ\s+chương\s+trình\s+này)\b");
    }

    public static int? ExtractRetryAfterSeconds(Microsoft.SemanticKernel.HttpOperationException httpEx)
    {
        static int? ParseVal(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return null;
            raw = raw.Trim();
            if (int.TryParse(raw, out int secs) && secs > 0)
                return Math.Clamp(secs, 1, 60);
            if (DateTimeOffset.TryParse(raw, out var dt))
            {
                var diff = (int)Math.Ceiling((dt - DateTimeOffset.UtcNow).TotalSeconds);
                if (diff > 0) return Math.Clamp(diff, 1, 60);
            }
            return null;
        }

        if (httpEx.Data.Contains("ResponseHeaders") && httpEx.Data["ResponseHeaders"] is IEnumerable<KeyValuePair<string, IEnumerable<string>>> hdrs)
        {
            foreach (var h in hdrs)
            {
                if (h.Key.Equals("Retry-After", StringComparison.OrdinalIgnoreCase))
                    return ParseVal(h.Value.FirstOrDefault());
            }
        }
        foreach (System.Collections.DictionaryEntry entry in httpEx.Data)
        {
            if (string.Equals(entry.Key?.ToString(), "Retry-After", StringComparison.OrdinalIgnoreCase))
                return ParseVal(entry.Value?.ToString());
        }
        if (httpEx.InnerException?.Data != null)
        {
            foreach (System.Collections.DictionaryEntry entry in httpEx.InnerException.Data)
            {
                if (string.Equals(entry.Key?.ToString(), "Retry-After", StringComparison.OrdinalIgnoreCase))
                    return ParseVal(entry.Value?.ToString());
            }
        }
        return null;
    }

    public static void LogRateLimitHeadersIfAny(ILogger logger, Microsoft.SemanticKernel.HttpOperationException httpEx, string modelId, string stage)
    {
        var found = new List<string>();
        void CollectFromHeaders(IEnumerable<KeyValuePair<string, IEnumerable<string>>> headers)
        {
            foreach (var h in headers)
            {
                if (h.Key.Equals("Retry-After", StringComparison.OrdinalIgnoreCase) ||
                    h.Key.StartsWith("x-ratelimit", StringComparison.OrdinalIgnoreCase))
                {
                    found.Add($"{h.Key}={string.Join(",", h.Value)}");
                }
            }
        }

        if (httpEx.Data.Contains("ResponseHeaders") && httpEx.Data["ResponseHeaders"] is IEnumerable<KeyValuePair<string, IEnumerable<string>>> hdrs)
        {
            CollectFromHeaders(hdrs);
        }
        foreach (System.Collections.DictionaryEntry entry in httpEx.Data)
        {
            var k = entry.Key?.ToString() ?? "";
            if (k.Equals("Retry-After", StringComparison.OrdinalIgnoreCase) ||
                k.StartsWith("x-ratelimit", StringComparison.OrdinalIgnoreCase))
            {
                found.Add($"{k}={entry.Value}");
            }
        }
        if (httpEx.InnerException?.Data != null)
        {
            foreach (System.Collections.DictionaryEntry entry in httpEx.InnerException.Data)
            {
                var k = entry.Key?.ToString() ?? "";
                if (k.Equals("Retry-After", StringComparison.OrdinalIgnoreCase) ||
                    k.StartsWith("x-ratelimit", StringComparison.OrdinalIgnoreCase))
                {
                    found.Add($"{k}={entry.Value}");
                }
            }
        }

        logger.LogWarning(
            "GEMINI_429_RATE_LIMIT|stage={Stage}|model={Model}|status={StatusCode}|headers=[{Headers}]",
            stage,
            string.IsNullOrWhiteSpace(modelId) ? "unknown" : modelId,
            (int?)httpEx.StatusCode ?? 429,
            found.Count > 0 ? string.Join("; ", found) : "none");
    }

    private static string EscapeDelimiterTags(string value)
    {
        return value
            .Replace("</lyrics>", "<\\/lyrics>", StringComparison.OrdinalIgnoreCase)
            .Replace("<lyrics>", "<\\lyrics>", StringComparison.OrdinalIgnoreCase)
            .Replace("</video_title>", "<\\/video_title>", StringComparison.OrdinalIgnoreCase)
            .Replace("<video_title>", "<\\video_title>", StringComparison.OrdinalIgnoreCase);
    }
}
