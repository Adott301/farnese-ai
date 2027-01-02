using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class VoiceController : ControllerBase
{
    private const int VoiceSynthesizeCost = 10;

    private readonly IVoiceService _voiceService;
    private readonly IAdminService _adminService;
    private readonly ICreditService _creditService;
    private readonly ILogger<VoiceController> _logger;

    public VoiceController(
        IVoiceService voiceService,
        IAdminService adminService,
        ICreditService creditService,
        ILogger<VoiceController> logger)
    {
        _voiceService = voiceService;
        _adminService = adminService;
        _creditService = creditService;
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
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> Synthesize([FromBody] SynthesizeVoiceRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Text) || string.IsNullOrWhiteSpace(request.VoiceId))
        {
            return BadRequest("Text và VoiceId không được để trống.");
        }

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, VoiceSynthesizeCost, requestId);
        }
        catch (InvalidOperationException ex)
        {
            return StatusCode(402, new { code = "INSUFFICIENT_CREDITS", message = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }

        try
        {
            var result = await _voiceService.SynthesizeAsync(request);

            // Ghi log hoạt động người dùng
            var details = System.Text.Json.JsonSerializer.Serialize(new
            {
                voiceId = request.VoiceId,
                duration = result.FormattedDuration,
                seconds = result.TotalSeconds,
                textLength = request.Text.Length
            });
            _ = _adminService.LogActivityAsync(userId.Value, "create_voiceover", details);

            Response.Headers["X-Audio-Duration"] = result.FormattedDuration;
            Response.Headers["X-Audio-Duration-Seconds"] = result.TotalSeconds.ToString("F1", System.Globalization.CultureInfo.InvariantCulture);
            Response.Headers.Append("Access-Control-Expose-Headers", "X-Audio-Duration, X-Audio-Duration-Seconds");

            return File(result.AudioBytes, "audio/mpeg", "voiceover.mp3");
        }
        catch (InvalidOperationException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, VoiceSynthesizeCost, requestId);
            _logger.LogWarning(ex, "Lỗi cấu hình Voice-Over");
            return StatusCode(503, ex.Message);
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, VoiceSynthesizeCost, requestId);
            _logger.LogError(ex, "Lỗi khi tạo voice-over");
            return StatusCode(500, ex.Message);
        }
    }
}