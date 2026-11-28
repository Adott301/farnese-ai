using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class RadioScriptController : ControllerBase
{
    private readonly IRadioScriptService _radioScriptService;
    private readonly IAdminService _adminService;
    private readonly ILogger<RadioScriptController> _logger;

    public RadioScriptController(
        IRadioScriptService radioScriptService,
        IAdminService adminService,
        ILogger<RadioScriptController> logger)
    {
        _radioScriptService = radioScriptService;
        _adminService = adminService;
        _logger = logger;
    }

    [HttpPost("generate")]
    public async Task<IActionResult> GenerateRadioScript([FromBody] GenerateRadioScriptRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SongLyrics))
        {
            return BadRequest("SongLyrics không được để trống.");
        }

        try
        {
            var script = await _radioScriptService.GenerateRadioScriptAsync(request);

            // Ghi log hoạt động người dùng (không làm chậm phản hồi)
            var userId = User.GetUserId();
            if (userId.HasValue)
            {
                var details = System.Text.Json.JsonSerializer.Serialize(new
                {
                    mood = request.Mood,
                    length = request.Length,
                    style = request.Style,
                    language = request.Language
                });
                _ = _adminService.LogActivityAsync(userId.Value, "generate_script", details);
            }

            return Ok(new GenerateRadioScriptResponse { Script = script });
        }
        catch (Microsoft.SemanticKernel.HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi HTTP từ SemanticKernel khi tạo radio script (StatusCode={StatusCode}): {ResponseContent}",
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode((int)(httpEx.StatusCode ?? System.Net.HttpStatusCode.InternalServerError),
                $"Lỗi từ Gemini AI ({httpEx.StatusCode}): {httpEx.ResponseContent ?? httpEx.Message}");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết khi tạo radio script: {Message}", ex.Message);
            return StatusCode(500, $"Đã có lỗi xảy ra khi tạo kịch bản radio: {ex.Message}");
        }
    }
}