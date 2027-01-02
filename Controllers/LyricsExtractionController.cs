using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class LyricsExtractionController : ControllerBase
{
    private const int ExtractCost = 2;
    private const int CleanupCost = 2;

    private readonly ILyricsExtractionService _service;
    private readonly IAdminService _adminService;
    private readonly ICreditService _creditService;
    private readonly AppDbContext _dbContext;
    private readonly ILogger<LyricsExtractionController> _logger;

    public LyricsExtractionController(
        ILyricsExtractionService service,
        IAdminService adminService,
        ICreditService creditService,
        AppDbContext dbContext,
        ILogger<LyricsExtractionController> logger)
    {
        _service = service;
        _adminService = adminService;
        _creditService = creditService;
        _dbContext = dbContext;
        _logger = logger;
    }

    /// <summary>
    /// Hậu xử lý transcript đã được người dùng chỉnh sửa bằng Gemini.
    /// </summary>
    [HttpPost("cleanup")]
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> CleanTranscript([FromBody] CleanTranscriptRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Text))
        {
            return BadRequest(new { message = "Transcript không được để trống." });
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
            await _creditService.DeductCreditsAsync(userId.Value, CleanupCost, requestId);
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
            var cleanedText = await _service.CleanTranscriptAsync(request.Text);
            return Ok(new { text = cleanedText });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, CleanupCost, requestId);
            _logger.LogError(ex, "Lỗi làm sạch transcript bằng Gemini (requestId={RequestId}).", requestId);
            return StatusCode(503, new { message = "Không thể làm sạch transcript lúc này." });
        }
    }

    /// <summary>
    /// Trích xuất nội dung bài hát/audio từ URL (YouTube, TikTok, Facebook, Instagram...) và chuyển thành text qua Whisper
    /// Hỗ trợ cả 2 endpoint: /from-url (frontend hiện tại) và /extract (chuẩn mới)
    /// </summary>
    [HttpPost("from-url")]
    [HttpPost("extract")]
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> ExtractFromUrl([FromBody] ExtractLyricsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Url))
        {
            return BadRequest("URL không được để trống.");
        }

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        try
        {
            await LyricsExtractionService.ValidateAndNormalizeExternalUrlAsync(request.Url);
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning(ex, "URL không hợp lệ hoặc bị chặn bảo mật: {Url}", request.Url);
            return BadRequest(new { message = ex.Message });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, ExtractCost, requestId);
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
            var resolvedLang = await ResolveRequestWhisperLanguageAsync(userId.Value, request.Language);
            var result = await _service.ExtractFromUrlAsync(request.Url, resolvedLang);
            if (result.IsInsufficient)
            {
                await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
                _logger.LogInformation(
                    "Hoàn {Cost} credit cho user {UserId} do extraction từ URL trả status=insufficient (requestId={RequestId}).",
                    ExtractCost, userId.Value, requestId);
            }
            return Ok(result);
        }
        catch (ArgumentException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "URL không hợp lệ hoặc bị chặn bảo mật: {Url}", request.Url);
            return BadRequest(new { message = ex.Message });
        }
        catch (SourceNotAvailableException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "Nguồn bị chặn/không khả dụng khi trích xuất URL: {Url}", request.Url);
            return UnprocessableEntity(new { code = ex.ErrorCode, message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "Lỗi trích xuất lyrics từ URL: {Url}", request.Url);
            return BadRequest(new { message = ex.Message });
        }
        catch (TimeoutException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "Timeout khi trích xuất lyrics từ URL: {Url}", request.Url);
            return StatusCode(408, ex.Message);
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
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
    [EnableRateLimiting("ai")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> ExtractFromFile([FromForm] IFormFile? file, [FromForm] string? language = null)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest("Vui lòng chọn file hợp lệ để tải lên.");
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
            await _creditService.DeductCreditsAsync(userId.Value, ExtractCost, requestId);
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
            var resolvedLang = await ResolveRequestWhisperLanguageAsync(userId.Value, language);
            _logger.LogInformation("Nhận yêu cầu trích xuất từ file: {FileName} ({Size} bytes, lang={Language})", file.FileName, file.Length, resolvedLang);
            var result = await _service.ExtractFromFileAsync(file, resolvedLang, HttpContext.RequestAborted);
            if (result.IsInsufficient)
            {
                await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
                _logger.LogInformation(
                    "Hoàn {Cost} credit cho user {UserId} do extraction từ Upload trả status=insufficient (requestId={RequestId}).",
                    ExtractCost, userId.Value, requestId);
            }

            // Ghi log hoạt động người dùng
            var details = System.Text.Json.JsonSerializer.Serialize(new
            {
                fileName = file.FileName,
                size = file.Length,
                contentType = file.ContentType
            });
            _ = _adminService.LogActivityAsync(userId.Value, "upload_file", details);

            return Ok(result);
        }
        catch (ArgumentException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "File upload không hợp lệ: {FileName} (requestId={RequestId})", file.FileName, requestId);
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning(ex, "Lỗi trích xuất file upload: {FileName} (requestId={RequestId})", file.FileName, requestId);
            return BadRequest(ex.Message);
        }
        catch (OperationCanceledException)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogWarning("Yêu cầu trích xuất file upload đã bị hủy bởi client (requestId={RequestId}).", requestId);
            return StatusCode(499, "Yêu cầu đã bị hủy.");
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ExtractCost, requestId);
            _logger.LogError(ex, "Lỗi không xác định khi xử lý file upload: {FileName} (requestId={RequestId})", file.FileName, requestId);
            return StatusCode(500, ex.Message);
        }
    }

    private async Task<string> ResolveRequestWhisperLanguageAsync(Guid userId, string? requestedLanguage)
    {
        if (!string.IsNullOrWhiteSpace(requestedLanguage))
        {
            return LyricsExtractionService.ResolveWhisperLanguage(requestedLanguage);
        }

        var preferredLang = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.PreferredLanguage)
            .FirstOrDefaultAsync();

        return LyricsExtractionService.ResolveWhisperLanguage(
            requestedLanguage,
            preferredLang,
            Request.Headers.AcceptLanguage.ToString());
    }
}
