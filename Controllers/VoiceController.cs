using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VoiceController : ControllerBase
{
    private readonly IVoiceService _voiceService;
    private readonly IAdminService _adminService;
    private readonly ILogger<VoiceController> _logger;

    public VoiceController(
        IVoiceService voiceService,
        IAdminService adminService,
        ILogger<VoiceController> logger)
    {
        _voiceService = voiceService;
        _adminService = adminService;
        _logger = logger;
    }

    /// <summary>
    /// Trả về danh sách giọng thật từ account ElevenLabs của user (không hardcode).
    /// </summary>
    [HttpGet("voices")]
    public async Task<IActionResult> GetVoices()
    {
        var voices = await _voiceService.GetAvailableVoicesAsync();
        return Ok(voices);
    }

    [HttpPost("synthesize")]
    [HttpPost("generate")]
    public async Task<IActionResult> Synthesize([FromBody] SynthesizeVoiceRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Text) || string.IsNullOrWhiteSpace(request.VoiceId))
        {
            return BadRequest("Text và VoiceId không được để trống.");
        }

        try
        {
            var result = await _voiceService.SynthesizeAsync(request);

            // Ghi log hoạt động người dùng
            var userId = User.GetUserId();
            if (userId.HasValue)
            {
                var details = System.Text.Json.JsonSerializer.Serialize(new
                {
                    voiceId = request.VoiceId,
                    duration = result.FormattedDuration,
                    seconds = result.TotalSeconds,
                    textLength = request.Text.Length
                });
                _ = _adminService.LogActivityAsync(userId.Value, "create_voiceover", details);
            }

            Response.Headers["X-Audio-Duration"] = result.FormattedDuration;
            Response.Headers["X-Audio-Duration-Seconds"] = result.TotalSeconds.ToString("F1", System.Globalization.CultureInfo.InvariantCulture);
            Response.Headers.Append("Access-Control-Expose-Headers", "X-Audio-Duration, X-Audio-Duration-Seconds");

            return File(result.AudioBytes, "audio/mpeg", "voiceover.mp3");
        }
        catch (InvalidOperationException ex)
        {
            // Lỗi cấu hình (thiếu API key)
            _logger.LogWarning(ex, "Lỗi cấu hình Voice-Over");
            return StatusCode(503, ex.Message);
        }
        catch (Exception ex)
        {
            // Lỗi từ ElevenLabs (402, 401, 429...) — ex.Message đã là friendly string
            _logger.LogError(ex, "Lỗi khi tạo voice-over");
            return StatusCode(500, ex.Message);
        }
    }
}