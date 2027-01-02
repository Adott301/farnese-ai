using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class SubtitleController : ControllerBase
{
    private const int SubtitleCost = 5;

    private readonly ISubtitleService _subtitleService;
    private readonly ICreditService _creditService;
    private readonly ILogger<SubtitleController> _logger;

    public SubtitleController(
        ISubtitleService subtitleService,
        ICreditService creditService,
        ILogger<SubtitleController> logger)
    {
        _subtitleService = subtitleService;
        _creditService = creditService;
        _logger = logger;
    }

    /// <summary>
    /// Nhận diện giọng nói từ Audio (Base64 hoặc FilePath) và tạo phụ đề tự động định dạng .SRT.
    /// Endpoint: POST /api/subtitle/generate
    /// </summary>
    [HttpPost("generate")]
    [EnableRateLimiting("ai")]
    [ProducesResponseType(typeof(GenerateSubtitleResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> GenerateSubtitle(
        [FromBody] GenerateSubtitleRequest request,
        [FromQuery] string? format = null,
        CancellationToken cancellationToken = default)
    {
        if (request == null)
        {
            return BadRequest(new GenerateSubtitleResponse
            {
                Success = false,
                ErrorMessage = "Dữ liệu yêu cầu rỗng."
            });
        }

        if (string.IsNullOrWhiteSpace(request.AudioBase64) && string.IsNullOrWhiteSpace(request.AudioFilePath))
        {
            return BadRequest(new GenerateSubtitleResponse
            {
                Success = false,
                ErrorMessage = "Cần cung cấp AudioBase64 hoặc AudioFilePath."
            });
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
            await _creditService.DeductCreditsAsync(userId.Value, SubtitleCost, requestId);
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
            string srtResult;

            if (!string.IsNullOrWhiteSpace(request.AudioBase64))
            {
                var rawBase64 = request.AudioBase64;
                var commaIndex = rawBase64.IndexOf(',');
                if (commaIndex >= 0 && rawBase64.Substring(0, commaIndex).Contains("base64", StringComparison.OrdinalIgnoreCase))
                {
                    rawBase64 = rawBase64.Substring(commaIndex + 1);
                }

                var audioBytes = Convert.FromBase64String(rawBase64.Trim());
                srtResult = await _subtitleService.GenerateSrtFromBytesAsync(audioBytes, request.Language, cancellationToken);
            }
            else
            {
                srtResult = await _subtitleService.GenerateSrtFromAudioAsync(request.AudioFilePath!, request.Language, cancellationToken);
            }

            // Nếu client yêu cầu xuất file trực tiếp (?format=file hoặc ?format=srt)
            if (string.Equals(format, "file", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(format, "srt", StringComparison.OrdinalIgnoreCase))
            {
                var srtBytes = Encoding.UTF8.GetBytes(srtResult);
                return File(srtBytes, "text/plain; charset=utf-8", "subtitles.srt");
            }

            // Đếm số block subtitle
            var segmentCount = srtResult
                .Split(new[] { "\r\n\r\n", "\n\n" }, StringSplitOptions.RemoveEmptyEntries)
                .Length;

            return Ok(new GenerateSubtitleResponse
            {
                Success = true,
                SrtContent = srtResult,
                Language = request.Language ?? "auto",
                SegmentCount = segmentCount
            });
        }
        catch (FileNotFoundException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, SubtitleCost, requestId);
            _logger.LogError(ex, "Không tìm thấy file âm thanh (requestId={RequestId}).", requestId);
            return NotFound(new GenerateSubtitleResponse { Success = false, ErrorMessage = ex.Message });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, SubtitleCost, requestId);
            _logger.LogError(ex, "Lỗi khi nhận diện giọng nói và tạo phụ đề (requestId={RequestId}).", requestId);
            return StatusCode(500, new GenerateSubtitleResponse
            {
                Success = false,
                ErrorMessage = $"Lỗi xử lý Whisper: {ex.Message}"
            });
        }
    }

    /// <summary>
    /// Nhận diện giọng nói từ file âm thanh upload trực tiếp qua multipart/form-data.
    /// Endpoint: POST /api/subtitle/upload
    /// </summary>
    [HttpPost("upload")]
    [EnableRateLimiting("ai")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadAndGenerateSubtitle(
        [FromForm] IFormFile file,
        [FromForm] string? language = "auto",
        [FromQuery] string? format = null,
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { success = false, message = "Vui lòng chọn file âm thanh để upload." });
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
            await _creditService.DeductCreditsAsync(userId.Value, SubtitleCost, requestId);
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
            await using var memoryStream = new MemoryStream();
            await file.CopyToAsync(memoryStream, cancellationToken);
            var audioBytes = memoryStream.ToArray();

            var srtResult = await _subtitleService.GenerateSrtFromBytesAsync(audioBytes, language, cancellationToken);

            if (string.Equals(format, "file", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(format, "srt", StringComparison.OrdinalIgnoreCase))
            {
                var srtBytes = Encoding.UTF8.GetBytes(srtResult);
                var baseName = Path.GetFileNameWithoutExtension(file.FileName);
                return File(srtBytes, "text/plain; charset=utf-8", $"{baseName}.srt");
            }

            var segmentCount = srtResult
                .Split(new[] { "\r\n\r\n", "\n\n" }, StringSplitOptions.RemoveEmptyEntries)
                .Length;

            return Ok(new GenerateSubtitleResponse
            {
                Success = true,
                SrtContent = srtResult,
                Language = language ?? "auto",
                SegmentCount = segmentCount
            });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, SubtitleCost, requestId);
            _logger.LogError(ex, "Lỗi khi xử lý file upload cho Whisper (requestId={RequestId}).", requestId);
            return StatusCode(500, new GenerateSubtitleResponse
            {
                Success = false,
                ErrorMessage = $"Lỗi xử lý Whisper: {ex.Message}"
            });
        }
    }
}

