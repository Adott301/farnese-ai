using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class UploadController : ControllerBase
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".webp", ".txt", ".pdf", ".docx", ".mp4", ".mov", ".mp3", ".wav"
    };

    private const long MaxFileSizeBytes = 100 * 1024 * 1024; // 100 MB
    private readonly IStorageService _storageService;
    private readonly ILogger<UploadController> _logger;

    public UploadController(IStorageService storageService, ILogger<UploadController> logger)
    {
        _storageService = storageService;
        _logger = logger;
    }

    [Authorize]
    [HttpPost]
    [RequestSizeLimit(MaxFileSizeBytes)]
    public async Task<IActionResult> Upload([FromForm] IFormFile? file, CancellationToken ct)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn tệp để tải lên." });
        }

        if (file.Length > MaxFileSizeBytes)
        {
            return BadRequest(new { message = "Tệp vượt quá giới hạn 100 MB." });
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
        {
            return BadRequest(new { message = "Định dạng tệp không được hỗ trợ. Chỉ hỗ trợ ảnh, tài liệu, MP4, MOV, MP3 và WAV." });
        }

        try
        {
            var url = await _storageService.UploadFileAsync(file, "chat-attachments", cancellationToken: ct);
            return Ok(new
            {
                url,
                fileName = file.FileName,
                contentType = file.ContentType,
                size = file.Length,
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi upload tệp đính kèm chat lên Supabase Storage.");
            return StatusCode(500, new { message = "Không thể tải tệp lên lúc này. Vui lòng thử lại sau." });
        }
    }
}
