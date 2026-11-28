using System.Text;
using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SubtitleController : ControllerBase
{
    private readonly ISubtitleService _subtitleService;
    private readonly ILogger<SubtitleController> _logger;

    public SubtitleController(ISubtitleService subtitleService, ILogger<SubtitleController> logger)
    {
        _subtitleService = subtitleService;
        _logger = logger;
    }

    /// <summary>
    /// Nhận diện giọng nói từ Audio (Base64 hoặc FilePath) và tạo phụ đề tự động định dạng .SRT.
    /// Endpoint: POST /api/subtitle/generate
    /// </summary>
    [HttpPost("generate")]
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
            _logger.LogError(ex, "Không tìm thấy file âm thanh.");
            return NotFound(new GenerateSubtitleResponse { Success = false, ErrorMessage = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi nhận diện giọng nói và tạo phụ đề.");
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
            _logger.LogError(ex, "Lỗi khi xử lý file upload cho Whisper.");
            return StatusCode(500, new GenerateSubtitleResponse
            {
                Success = false,
                ErrorMessage = $"Lỗi xử lý Whisper: {ex.Message}"
            });
        }
    }
}

