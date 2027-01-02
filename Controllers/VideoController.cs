using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class VideoController : ControllerBase
{
    private const int RenderVideoCost = 20;

    private readonly IVideoService _videoService;
    private readonly IAdminService _adminService;
    private readonly ICreditService _creditService;
    private readonly ILogger<VideoController> _logger;

    public VideoController(
        IVideoService videoService,
        IAdminService adminService,
        ICreditService creditService,
        ILogger<VideoController> logger)
    {
        _videoService = videoService;
        _adminService = adminService;
        _creditService = creditService;
        _logger = logger;
    }

    /// <summary>
    /// Tìm kiếm video nền từ Pixabay theo từ khóa và chế độ Free/Premium.
    /// Endpoint: GET /api/video/search?query={keyword}&isPremium={bool}
    /// </summary>
    [HttpGet("search")]
    public async Task<IActionResult> Search([FromQuery] string? query, [FromQuery] bool isPremium = false)
    {
        try
        {
            var videos = await _videoService.SearchVideosAsync(query, isPremium);
            return Ok(videos);
        }
        catch (HttpRequestException ex) when (ex.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
        {
            _logger.LogWarning("Pixabay API Rate limit exceeded (429).");
            return StatusCode(429, new { message = "Hệ thống đang tạm thời giới hạn tìm kiếm. Vui lòng đợi vài giây rồi thử lại." });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "Lỗi khi tìm kiếm video từ Pixabay.");
            return StatusCode(502, new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi không xác định khi tìm kiếm video.");
            return StatusCode(500, new { message = "Đã xảy ra lỗi khi tìm kiếm video stock." });
        }
    }

    /// <summary>
    /// Ghép video stock với file âm thanh (đã mix) thành video MP4 hoàn chỉnh.
    /// Endpoint: POST /api/video/render
    /// </summary>
    [HttpPost("render")]
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> Render([FromBody] RenderVideoRequest request)
    {
        if (request == null)
        {
            return BadRequest(new { message = "Dữ liệu yêu cầu render không hợp lệ." });
        }

        if (string.IsNullOrWhiteSpace(request.VideoUrl))
        {
            return BadRequest(new { message = "Thiếu đường dẫn VideoUrl để tiến hành render." });
        }

        if (string.IsNullOrWhiteSpace(request.AudioBase64) && string.IsNullOrWhiteSpace(request.VoiceOverBase64))
        {
            return BadRequest(new { message = "Cần cung cấp AudioBase64 hoặc VoiceOverBase64 để tạo âm thanh cho video." });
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
            await _creditService.DeductCreditsAsync(userId.Value, RenderVideoCost, requestId);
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
            var result = await _videoService.RenderVideoAsync(request);
            return File(result.VideoBytes, result.ContentType, result.FileName);
        }
        catch (ArgumentException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogWarning(ex, "Dữ liệu render video không hợp lệ.");
            return BadRequest(new { message = ex.Message });
        }
        catch (FileNotFoundException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogError(ex, "Không tìm thấy file nguồn khi render video.");
            return NotFound(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogError(ex, "Lỗi khi render video qua FFmpeg.");
            return StatusCode(500, new { message = $"Đã xảy ra lỗi khi xử lý render video: {ex.Message}" });
        }
    }

    /// <summary>
    /// Ghép danh sách video stock theo Timeline với file âm thanh (đã mix) thành video MP4 hoàn chỉnh.
    /// Endpoint: POST /api/video/render-timeline
    /// </summary>
    [HttpPost("render-timeline")]
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> RenderTimeline([FromBody] RenderVideoTimelineRequest request)
    {
        if (request == null)
        {
            return BadRequest(new { message = "Dữ liệu yêu cầu render không hợp lệ." });
        }

        var hasClips = request.Clips != null && request.Clips.Count > 0;
        if (hasClips)
        {
            foreach (var clip in request.Clips!)
            {
                if (clip == null || string.IsNullOrWhiteSpace(clip.Url))
                {
                    return BadRequest(new { message = "Mỗi clip trong Timeline phải có đường dẫn Url hợp lệ." });
                }

                if (double.IsNaN(clip.StartSec) || double.IsInfinity(clip.StartSec) || clip.StartSec < 0)
                {
                    return BadRequest(new { message = "StartSec của clip phải lớn hơn hoặc bằng 0." });
                }

                if (double.IsNaN(clip.DurationSec) || double.IsInfinity(clip.DurationSec) || clip.DurationSec <= 0)
                {
                    return BadRequest(new { message = "DurationSec của clip phải lớn hơn 0." });
                }

                if (clip.TrimStartSec.HasValue && (double.IsNaN(clip.TrimStartSec.Value) || double.IsInfinity(clip.TrimStartSec.Value) || clip.TrimStartSec.Value < 0))
                {
                    return BadRequest(new { message = "TrimStartSec của clip phải lớn hơn hoặc bằng 0." });
                }

                if (clip.TrimEndSec.HasValue)
                {
                    var effectiveTrimStart = clip.TrimStartSec ?? 0;
                    if (double.IsNaN(clip.TrimEndSec.Value) || double.IsInfinity(clip.TrimEndSec.Value) || clip.TrimEndSec.Value <= effectiveTrimStart)
                    {
                        return BadRequest(new { message = "TrimEndSec của clip phải lớn hơn TrimStartSec." });
                    }
                }
            }
        }
        else if (request.VideoUrls == null || request.VideoUrls.Count == 0 || request.VideoUrls.All(string.IsNullOrWhiteSpace))
        {
            return BadRequest(new { message = "Cần cung cấp ít nhất một đường dẫn video trong Timeline." });
        }

        if (string.IsNullOrWhiteSpace(request.AudioBase64) && string.IsNullOrWhiteSpace(request.VoiceOverBase64))
        {
            return BadRequest(new { message = "Cần cung cấp AudioBase64 hoặc VoiceOverBase64 để tạo âm thanh cho video." });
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
            await _creditService.DeductCreditsAsync(userId.Value, RenderVideoCost, requestId);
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
            var result = await _videoService.RenderVideoTimelineAsync(request);

            // Ghi log hoạt động người dùng
            var details = System.Text.Json.JsonSerializer.Serialize(new
            {
                fileName = result.FileName,
                videoCount = hasClips ? request.Clips!.Count : (request.VideoUrls?.Count ?? 0),
                hasSubtitles = request.EnableSubtitles
            });
            _ = _adminService.LogActivityAsync(userId.Value, "render_video", details);

            return File(result.VideoBytes, result.ContentType, result.FileName);
        }
        catch (ArgumentException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogWarning(ex, "Dữ liệu render timeline video không hợp lệ.");
            return BadRequest(new { message = ex.Message });
        }
        catch (FileNotFoundException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogError(ex, "Không tìm thấy file nguồn khi render timeline video.");
            return NotFound(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, RenderVideoCost, requestId);
            _logger.LogError(ex, "Lỗi khi render timeline video qua FFmpeg.");
            return StatusCode(500, new { message = $"Đã xảy ra lỗi khi xử lý render timeline video: {ex.Message}" });
        }
    }
}
