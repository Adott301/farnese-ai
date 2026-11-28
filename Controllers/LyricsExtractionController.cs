using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class LyricsExtractionController : ControllerBase
{
    private readonly ILyricsExtractionService _service;
    private readonly IAdminService _adminService;
    private readonly ILogger<LyricsExtractionController> _logger;

    public LyricsExtractionController(
        ILyricsExtractionService service,
        IAdminService adminService,
        ILogger<LyricsExtractionController> logger)
    {
        _service = service;
        _adminService = adminService;
        _logger = logger;
    }

    /// <summary>
    /// Trích xuất nội dung bài hát/audio từ URL (YouTube, TikTok, Facebook, Instagram...) và chuyển thành text qua Whisper
    /// Hỗ trợ cả 2 endpoint: /from-url (frontend hiện tại) và /extract (chuẩn mới)
    /// </summary>
    [HttpPost("from-url")]
    [HttpPost("extract")]
    public async Task<IActionResult> ExtractFromUrl([FromBody] ExtractLyricsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Url))
        {
            return BadRequest("URL không được để trống.");
        }

        try
        {
            var result = await _service.ExtractFromUrlAsync(request.Url);
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            // Các lỗi cụ thể: Link không hỗ trợ, Video private/yêu cầu đăng nhập, Không tải được audio, Whisper lỗi...
            _logger.LogWarning(ex, "Lỗi trích xuất lyrics từ URL: {Url}", request.Url);
            return BadRequest(ex.Message);
        }
        catch (TimeoutException ex)
        {
            // Trường hợp 5: Timeout 3 phút
            _logger.LogWarning(ex, "Timeout khi trích xuất lyrics từ URL: {Url}", request.Url);
            return StatusCode(408, ex.Message);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi không xác định khi trích xuất lyrics từ URL: {Url}", request.Url);
            return StatusCode(500, ex.Message);
        }
    }

    /// <summary>
    /// Trích xuất nội dung từ file tải lên:
    /// - Video/Audio (.mp4, .mov, .webm, .mp3, .wav, .m4a): Dùng Whisper để nhận diện giọng nói thành văn bản
    /// - Tài liệu (.pdf, .docx, .txt): Đọc nội dung văn bản trực tiếp
    /// </summary>
    [HttpPost("upload")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> ExtractFromFile([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest("Vui lòng chọn file hợp lệ để tải lên.");
        }

        try
        {
            _logger.LogInformation("Nhận yêu cầu trích xuất từ file: {FileName} ({Size} bytes)", file.FileName, file.Length);
            var result = await _service.ExtractFromFileAsync(file, HttpContext.RequestAborted);

            // Ghi log hoạt động người dùng
            var userId = User.GetUserId();
            if (userId.HasValue)
            {
                var details = System.Text.Json.JsonSerializer.Serialize(new
                {
                    fileName = file.FileName,
                    size = file.Length,
                    contentType = file.ContentType
                });
                _ = _adminService.LogActivityAsync(userId.Value, "upload_file", details);
            }

            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Lỗi trích xuất file upload: {FileName}", file.FileName);
            return BadRequest(ex.Message);
        }
        catch (OperationCanceledException)
        {
            _logger.LogWarning("Yêu cầu trích xuất file upload đã bị hủy bởi client.");
            return StatusCode(499, "Yêu cầu đã bị hủy.");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi không xác định khi xử lý file upload: {FileName}", file.FileName);
            return StatusCode(500, ex.Message);
        }
    }
}
