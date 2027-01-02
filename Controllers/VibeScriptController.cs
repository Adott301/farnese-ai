using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.SemanticKernel;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class VibeScriptController : ControllerBase
{
    private const int GenerateScriptCost = 5;
    private const int RegenerateSectionCost = 2;
    private const int GenerateVariantsCost = 5;

    private readonly IVibeScriptService _vibeScriptService;
    private readonly ICreditService _creditService;
    private readonly ILogger<VibeScriptController> _logger;

    public VibeScriptController(
        IVibeScriptService vibeScriptService,
        ICreditService creditService,
        ILogger<VibeScriptController> logger)
    {
        _vibeScriptService = vibeScriptService;
        _creditService = creditService;
        _logger = logger;
    }

    [HttpPost("generate")]
    [EnableRateLimiting("ai")]
    [ProducesResponseType(typeof(GenerateScriptResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GenerateScript([FromBody] GenerateScriptRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SongLyrics))
        {
            return BadRequest("SongLyrics không được để trống.");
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
            await _creditService.DeductCreditsAsync(userId.Value, GenerateScriptCost, requestId);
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
            var script = await _vibeScriptService.GenerateScriptAsync(request);
            return Ok(new GenerateScriptResponse { Script = script });
        }
        catch (HttpOperationException httpEx)
        {
            await _creditService.RefundCreditsAsync(userId.Value, GenerateScriptCost, requestId);
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi tạo kịch bản: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, GenerateScriptCost, requestId);
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi tạo kịch bản: {ex.Message}" });
        }
    }

    [HttpPost("regenerate-section")]
    [EnableRateLimiting("ai")]
    [ProducesResponseType(typeof(RegenerateSectionResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> RegenerateSection([FromBody] RegenerateSectionRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.FullScript))
            return BadRequest("FullScript không được để trống.");

        if (string.IsNullOrWhiteSpace(request.SelectedText))
            return BadRequest("SelectedText không được để trống.");

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, RegenerateSectionCost, requestId);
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
            var replacement = await _vibeScriptService.RegenerateSectionAsync(request);
            return Ok(new RegenerateSectionResponse { ReplacementText = replacement });
        }
        catch (HttpOperationException httpEx)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RegenerateSectionCost, requestId);
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi viết lại đoạn: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RegenerateSectionCost, requestId);
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi viết lại đoạn: {ex.Message}" });
        }
    }

    [HttpPost("generate-variants")]
    [EnableRateLimiting("ai")]
    [ProducesResponseType(typeof(GenerateVariantsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GenerateVariants([FromBody] GenerateVariantsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SongLyrics))
            return BadRequest("SongLyrics không được để trống.");

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, GenerateVariantsCost, requestId);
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
            var response = await _vibeScriptService.GenerateVariantsAsync(request);
            return Ok(response);
        }
        catch (HttpOperationException httpEx)
        {
            await _creditService.RefundCreditsAsync(userId.Value, GenerateVariantsCost, requestId);
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi tạo variants: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, GenerateVariantsCost, requestId);
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi tạo variants: {ex.Message}" });
        }
    }
}