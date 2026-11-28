using Microsoft.AspNetCore.Mvc;
using Microsoft.SemanticKernel;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VibeScriptController : ControllerBase
{
    private readonly IVibeScriptService _vibeScriptService;
    private readonly ILogger<VibeScriptController> _logger;

    public VibeScriptController(
        IVibeScriptService vibeScriptService,
        ILogger<VibeScriptController> logger)
    {
        _vibeScriptService = vibeScriptService;
        _logger = logger;
    }

    [HttpPost("generate")]
    [ProducesResponseType(typeof(GenerateScriptResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GenerateScript([FromBody] GenerateScriptRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SongLyrics))
        {
            return BadRequest("SongLyrics không được để trống.");
        }

        try
        {
            var script = await _vibeScriptService.GenerateScriptAsync(request);
            return Ok(new GenerateScriptResponse { Script = script });
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi tạo kịch bản: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi tạo kịch bản: {ex.Message}" });
        }
    }

    [HttpPost("regenerate-section")]
    [ProducesResponseType(typeof(RegenerateSectionResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> RegenerateSection([FromBody] RegenerateSectionRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.FullScript))
            return BadRequest("FullScript không được để trống.");

        if (string.IsNullOrWhiteSpace(request.SelectedText))
            return BadRequest("SelectedText không được để trống.");

        try
        {
            var replacement = await _vibeScriptService.RegenerateSectionAsync(request);
            return Ok(new RegenerateSectionResponse { ReplacementText = replacement });
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi viết lại đoạn: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi viết lại đoạn: {ex.Message}" });
        }
    }

    [HttpPost("generate-variants")]
    [ProducesResponseType(typeof(GenerateVariantsResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GenerateVariants([FromBody] GenerateVariantsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SongLyrics))
            return BadRequest("SongLyrics không được để trống.");

        try
        {
            var response = await _vibeScriptService.GenerateVariantsAsync(request);
            return Ok(response);
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi chi tiết từ Semantic Kernel (StatusCode: {StatusCode}): {ResponseContent}", 
                httpEx.StatusCode, httpEx.ResponseContent);
            return StatusCode(500, new { 
                message = $"Lỗi khi tạo variants: {httpEx.Message}", 
                detail = httpEx.ResponseContent 
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết: {Message}", ex.Message);
            return StatusCode(500, new { message = $"Lỗi khi tạo variants: {ex.Message}" });
        }
    }
}