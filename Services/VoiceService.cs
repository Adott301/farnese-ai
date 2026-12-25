using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public record VoiceSynthesisResult(
    byte[] AudioBytes,
    TimeSpan Duration,
    string FormattedDuration,
    double TotalSeconds
);

public interface IVoiceService
{
    Task<VoiceSynthesisResult> SynthesizeAsync(SynthesizeVoiceRequest request);
    Task<List<VoiceOption>> GetAvailableVoicesAsync();
}

public class VoiceService : IVoiceService
{
    private readonly HttpClient _httpClient;
    private readonly string _apiKey;
    private readonly ILogger<VoiceService> _logger;

    // ✅ Model miễn phí, hỗ trợ tiếng Việt (thay thế eleven_multilingual_v2 yêu cầu trả phí)
    private const string TtsModel = "eleven_turbo_v2_5";

    // Fallback cứng — dùng khi API fetch thất bại.
    // Đây là các giọng "premade" của ElevenLabs, hoạt động với mọi tài khoản free.
    private static readonly List<VoiceOption> FallbackVoices = new()
    {
        new VoiceOption { VoiceId = "21m00Tcm4TlvDq8ikWAM", Name = "Rachel (Nữ · Trung tính)", IsPremium = false },
        new VoiceOption { VoiceId = "pNInz6obpgDQGcFmaJgB", Name = "Adam (Nam · Trầm ấm)",     IsPremium = false },
        new VoiceOption { VoiceId = "EXAVITQu4vr4xnSDxMaL", Name = "Bella (Nữ · Nhẹ nhàng)",  IsPremium = false },
        new VoiceOption { VoiceId = "yoZ06aMxZJJ28mfd3POQ", Name = "Sam (Nam · Tự tin)",        IsPremium = false },
    };

    // DTO parse response của GET /v1/voices
    private record ElevenLabsVoicesResponse(
        [property: JsonPropertyName("voices")] List<ElevenLabsVoice>? Voices
    );
    private record ElevenLabsVoice(
        [property: JsonPropertyName("voice_id")] string VoiceId,
        [property: JsonPropertyName("name")]     string Name,
        [property: JsonPropertyName("category")] string? Category,
        [property: JsonPropertyName("description")] string? Description = null,
        [property: JsonPropertyName("preview_url")] string? PreviewUrl = null,
        [property: JsonPropertyName("labels")] Dictionary<string, string>? Labels = null
    );

    public VoiceService(HttpClient httpClient, IConfiguration configuration, ILogger<VoiceService> logger)
    {
        _httpClient = httpClient;
        _apiKey     = configuration["ElevenLabs:ApiKey"] ?? string.Empty;
        _logger     = logger;

        if (string.IsNullOrWhiteSpace(_apiKey))
        {
            _logger.LogWarning("ElevenLabs:ApiKey chưa cấu hình — Voice-Over sẽ không hoạt động.");
        }
        else
        {
            var keyPreview = _apiKey.Length > 10 ? $"{_apiKey[..7]}...{_apiKey[^4..]}" : "***";
            _logger.LogInformation("ElevenLabs:ApiKey đã nạp thành công: {Preview}", keyPreview);
        }
    }

    /// <summary>
    /// Thử fetch giọng từ API của account; nếu lỗi thì fallback về danh sách mặc định.
    /// </summary>
    public async Task<List<VoiceOption>> GetAvailableVoicesAsync()
    {
        if (string.IsNullOrWhiteSpace(_apiKey))
            return FallbackVoices;

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.elevenlabs.io/v1/voices");
            req.Headers.Add("xi-api-key", _apiKey);

            var res = await _httpClient.SendAsync(req);

            if (!res.IsSuccessStatusCode)
            {
                _logger.LogWarning("Fetch voices thất bại ({Status}) — dùng fallback list.", res.StatusCode);
                return FallbackVoices;
            }

            var json   = await res.Content.ReadAsStringAsync();
            var parsed = JsonSerializer.Deserialize<ElevenLabsVoicesResponse>(json);

            var voices = parsed?.Voices?
                .Select(v => new VoiceOption
                {
                    VoiceId   = v.VoiceId,
                    Name      = v.Name,
                    Description = v.Description,
                    Gender = v.Labels?.GetValueOrDefault("gender"),
                    PreviewUrl = v.PreviewUrl,
                    // "premade" = giọng hệ thống miễn phí; các loại khác (generated, cloned) có thể cần trả phí
                    IsPremium = v.Category != null && v.Category != "premade",
                })
                .ToList();

            if (voices is null || voices.Count == 0)
            {
                _logger.LogWarning("API trả về 0 giọng — dùng fallback list.");
                return FallbackVoices;
            }

            _logger.LogInformation("Đã tải {Count} giọng từ ElevenLabs.", voices.Count);
            return voices;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi fetch voice list — dùng fallback list.");
            return FallbackVoices;
        }
    }

    public async Task<VoiceSynthesisResult> SynthesizeAsync(SynthesizeVoiceRequest request)
    {
        if (string.IsNullOrWhiteSpace(_apiKey))
            throw new InvalidOperationException(
                "ElevenLabs API key chưa cấu hình. Thêm 'ElevenLabs:ApiKey' vào appsettings.json.");

        var url = $"https://api.elevenlabs.io/v1/text-to-speech/{request.VoiceId}";

        var payload = new
        {
            text         = request.Text,
            model_id     = TtsModel,   // ✅ eleven_turbo_v2_5 — free tier, hỗ trợ tiếng Việt
            voice_settings = new { stability = 0.5, similarity_boost = 0.75 }
        };

        using var httpReq = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };
        httpReq.Headers.Add("xi-api-key", _apiKey);
        httpReq.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("audio/mpeg"));

        _logger.LogInformation("Gọi ElevenLabs TTS | voice: {VoiceId} | model: {Model}", request.VoiceId, TtsModel);

        var response = await _httpClient.SendAsync(httpReq);

        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync();
            _logger.LogError("ElevenLabs lỗi HTTP {Status} ({StatusCodeNumber}): {Body}", response.StatusCode, (int)response.StatusCode, body);

            var msg = (int)response.StatusCode switch
            {
                401 => $"API key ElevenLabs không hợp lệ (401 Unauthorized). Chi tiết: {body}",
                402 => $"Tài khoản hoặc giọng đọc này yêu cầu gói trả phí (402 PaymentRequired). Chi tiết: {body}",
                403 => $"API key bị từ chối truy cập (403 Forbidden). Chi tiết: {body}",
                429 => $"Hết hạn mức hoặc quá giới hạn lượt gọi (429 RateLimit/QuotaExceeded). Chi tiết: {body}",
                _   => $"Lỗi từ ElevenLabs [{(int)response.StatusCode} {response.StatusCode}]: {body}"
            };

            throw new Exception(msg);
        }

        var audioBytes = await response.Content.ReadAsByteArrayAsync();

        // Sử dụng TagLibSharp để đo thời lượng file audio chính xác
        TimeSpan duration = TimeSpan.Zero;
        var tempFilePath = Path.Combine(Path.GetTempPath(), $"voice_{Guid.NewGuid():N}.mp3");
        try
        {
            await File.WriteAllBytesAsync(tempFilePath, audioBytes);
            using var tagFile = TagLib.File.Create(tempFilePath);
            duration = tagFile.Properties.Duration;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể đọc thời lượng audio bằng TagLibSharp.");
        }
        finally
        {
            if (File.Exists(tempFilePath))
            {
                try { File.Delete(tempFilePath); } catch { }
            }
        }

        string formattedDuration = $"{(int)duration.TotalMinutes:D2}:{duration.Seconds:D2}";
        _logger.LogInformation("Thời lượng Voice-Over đã tạo: {Duration} ({Seconds:F1}s)", formattedDuration, duration.TotalSeconds);

        return new VoiceSynthesisResult(audioBytes, duration, formattedDuration, duration.TotalSeconds);
    }
}
