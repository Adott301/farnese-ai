using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class UploadController : ControllerBase
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".webp", ".txt", ".pdf", ".docx", ".mp4", ".mov", ".mp3", ".wav"
    };

    private const long MaxFileSizeBytes = 100 * 1024 * 1024; // 100 MB
    private const long MaxStudioMediaBytes = 50L * 1024 * 1024; // 50 MB (Supabase free-tier cap)

    private static readonly Dictionary<string, string[]> StudioMediaAllowedMimeByExtension =
        new(StringComparer.OrdinalIgnoreCase)
        {
            // Video
            [".mp4"] = new[] { "video/mp4" },
            [".webm"] = new[] { "video/webm" },
            [".mov"] = new[] { "video/quicktime" },
            [".m4v"] = new[] { "video/x-m4v" },
            // Audio
            [".mp3"] = new[] { "audio/mpeg" },
            [".wav"] = new[] { "audio/wav", "audio/x-wav" },
            [".m4a"] = new[] { "audio/mp4", "audio/m4a" },
            [".ogg"] = new[] { "audio/ogg" },
        };

    private static readonly Regex SafeFileNameRegex = new(@"[^a-zA-Z0-9._-]", RegexOptions.Compiled);
    private static readonly Regex RepeatedSeparatorsRegex = new(@"[_-]{2,}", RegexOptions.Compiled);
    private readonly IStorageService _storageService;
    private readonly ILogger<UploadController> _logger;

    public UploadController(IStorageService storageService, ILogger<UploadController> logger)
    {
        _storageService = storageService;
        _logger = logger;
    }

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

    [HttpPost("media")]
    [EnableRateLimiting("ai")]
    [RequestSizeLimit(MaxStudioMediaBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxStudioMediaBytes)]
    public async Task<IActionResult> UploadMedia([FromForm] IFormFile? file, CancellationToken ct)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (string.IsNullOrWhiteSpace(userId))
        {
            return Unauthorized(new { message = "Không xác định được người dùng từ token." });
        }

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn tệp video hoặc âm thanh để tải lên." });
        }

        if (file.Length > MaxStudioMediaBytes)
        {
            return StatusCode(StatusCodes.Status413PayloadTooLarge, new
            {
                message = "Tệp vượt quá giới hạn tối đa 50 MB."
            });
        }

        var ext = Path.GetExtension(file.FileName)?.ToLowerInvariant() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(ext) || !StudioMediaAllowedMimeByExtension.TryGetValue(ext, out var allowedMimes))
        {
            return BadRequest(new
            {
                message = "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận MP4, WEBM, MOV, M4V, MP3, WAV, M4A và OGG."
            });
        }

        var incomingMime = (file.ContentType ?? string.Empty).Split(';')[0].Trim().ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(incomingMime) &&
            !string.Equals(incomingMime, "application/octet-stream", StringComparison.OrdinalIgnoreCase) &&
            !allowedMimes.Contains(incomingMime, StringComparer.OrdinalIgnoreCase))
        {
            return BadRequest(new
            {
                message = $"MIME type '{incomingMime}' không khớp với phần mở rộng '{ext}'."
            });
        }

        var resolvedMime = allowedMimes.Contains(incomingMime, StringComparer.OrdinalIgnoreCase)
            ? incomingMime
            : allowedMimes[0];

        var safeUserId = SafeFileNameRegex.Replace(userId.Trim(), "_");
        var sanitizedName = SanitizeStudioFileName(file.FileName, ext);
        var storedFileName = $"{Guid.NewGuid():N}-{sanitizedName}";
        var folder = $"studio-media/{safeUserId}";

        try
        {
            var url = await _storageService.UploadFileAsync(file, folder, storedFileName, ct);
            return Ok(new
            {
                url,
                fileName = sanitizedName,
                mimeType = resolvedMime,
                size = file.Length,
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi upload studio media lên Supabase Storage.");
            return StatusCode(500, new { message = "Không thể tải tệp media lên lúc này. Vui lòng thử lại sau." });
        }
    }

    private static string SanitizeStudioFileName(string originalFileName, string normalizedExt)
    {
        var baseName = Path.GetFileNameWithoutExtension(Path.GetFileName(originalFileName ?? string.Empty)).Trim();
        baseName = SafeFileNameRegex.Replace(baseName, "_");
        baseName = RepeatedSeparatorsRegex.Replace(baseName, "_").Trim('.', '_', '-');
        if (string.IsNullOrWhiteSpace(baseName))
        {
            baseName = "media";
        }
        if (baseName.Length > 60)
        {
            baseName = baseName[..60].TrimEnd('.', '_', '-');
        }
        return $"{baseName}{normalizedExt}";
    }
}
