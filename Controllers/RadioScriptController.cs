using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class RadioScriptController : ControllerBase
{
    private const int GenerateScriptCost = 5;

    private readonly IRadioScriptService _radioScriptService;
    private readonly IAdminService _adminService;
    private readonly ICreditService _creditService;
    private readonly ILogger<RadioScriptController> _logger;

    public RadioScriptController(
        IRadioScriptService radioScriptService,
        IAdminService adminService,
        ICreditService creditService,
        ILogger<RadioScriptController> logger)
    {
        _radioScriptService = radioScriptService;
        _adminService = adminService;
        _creditService = creditService;
        _logger = logger;
    }

    [HttpPost("generate")]
    public async Task<IActionResult> GenerateRadioScript([FromBody] GenerateRadioScriptRequest? request)
    {
        if (request == null || (!request.ForceThemeOnly && string.IsNullOrWhiteSpace(request.SongLyrics) && string.IsNullOrWhiteSpace(request.Url)))
        {
            return BadRequest(new { message = "Vui lòng cung cấp lời bài hát (SongLyrics) hoặc liên kết video (Url)." });
        }

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        try
        {
            var response = await _radioScriptService.GenerateRadioScriptPipelineAsync(
                request,
                userId.Value,
                GenerateScriptCost,
                HttpContext.RequestAborted);

            // Ghi log hoạt động người dùng (không làm chậm phản hồi)
            var details = System.Text.Json.JsonSerializer.Serialize(new
            {
                mood = request.Mood ?? "(default)",
                length = request.Length ?? request.Duration ?? "Medium",
                style = request.Style ?? "Indie Pop",
                language = request.OutputLanguage ?? request.Language ?? "(default)",
                warningsCount = response.Warnings.Count
            });
            _ = _adminService.LogActivityAsync(userId.Value, "generate_script", details);

            return Ok(response);
        }
        catch (ThemeValidationException ex)
        {
            return BadRequest(new { code = ex.Code, message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InsufficientCreditsException ex)
        {
            return StatusCode(403, new { code = "INSUFFICIENT_CREDITS", message = ex.Message });
        }
        catch (InsufficientLyricsException ex)
        {
            return UnprocessableEntity(new { code = "INSUFFICIENT_LYRICS", message = ex.Message });
        }
        catch (UnreliableLyricsException ex)
        {
            return UnprocessableEntity(new
            {
                code = ex.ErrorCode,
                message = ex.Message,
                uncertainRatio = Math.Round(ex.UncertainLineRatio, 3),
                requestId = ex.RequestId ?? HttpContext.TraceIdentifier,
                flaggedLines = ex.FlaggedLines
            });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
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