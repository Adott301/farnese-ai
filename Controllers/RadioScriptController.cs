using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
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
    private readonly IConfiguration? _configuration;

    public RadioScriptController(
        IRadioScriptService radioScriptService,
        IAdminService adminService,
        ICreditService creditService,
        ILogger<RadioScriptController> logger,
        IConfiguration? configuration = null)
    {
        _radioScriptService = radioScriptService;
        _adminService = adminService;
        _creditService = creditService;
        _logger = logger;
        _configuration = configuration;
    }

    [AllowAnonymous]
    [HttpGet("config")]
    public IActionResult GetPublicConfig()
    {
        var themeModeEnabled = bool.TryParse(_configuration?["Radio:ThemeModeEnabled"], out var enabled) && enabled;
        var allowedSources = _configuration?.GetSection("Radio:AllowedSources").Get<string[]>() ?? Array.Empty<string>();
        return Ok(new
        {
            themeModeEnabled,
            allowedSources
        });
    }

    [HttpPost("generate")]
    [EnableRateLimiting("ai")]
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
            return StatusCode(402, new { code = "INSUFFICIENT_CREDITS", message = ex.Message });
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
        catch (SensitiveContentException ex)
        {
            return UnprocessableEntity(new
            {
                code = ex.ErrorCode,
                message = ex.Message,
                supportResources = ex.SupportResources
            });
        }
        catch (SourceNotAvailableException ex)
        {
            return UnprocessableEntity(new
            {
                code = ex.ErrorCode,
                message = ex.Message
            });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
        catch (Microsoft.SemanticKernel.HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi HTTP từ SemanticKernel khi tạo radio script (StatusCode={StatusCode})",
                httpEx.StatusCode);
            var retryAfterSec = LyricsAnalysisService.ExtractRetryAfterSeconds(httpEx) ?? 15;
            Response.Headers["Retry-After"] = retryAfterSec.ToString();
            return StatusCode(503, new
            {
                code = "AI_BUSY",
                message = "Hệ thống đang bận. Bạn chưa bị trừ credit, hãy thử lại sau ít phút."
            });
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            _logger.LogError(ex, "Timeout khi tạo radio script");
            return StatusCode(504, new
            {
                code = "AI_TIMEOUT",
                message = "Hệ thống đang bận. Bạn chưa bị trừ credit, hãy thử lại sau ít phút."
            });
        }
        catch (Exception ex)
        {
            var errRequestId = HttpContext.TraceIdentifier;
            _logger.LogError(ex, "Lỗi nội bộ khi tạo radio script (RequestId={RequestId})", errRequestId);
            return StatusCode(500, new
            {
                code = "INTERNAL_ERROR",
                message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau."
            });
        }
    }
}