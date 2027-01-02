using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class UsersController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IStorageService _storageService;
    private readonly ILogger<UsersController> _logger;

    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".gif"
    };

    public UsersController(
        AppDbContext context,
        IStorageService storageService,
        ILogger<UsersController> logger)
    {
        _context = context;
        _storageService = storageService;
        _logger = logger;
    }

    private Guid? GetCurrentUserId()
    {
        var subClaim = User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue("sub")
                    ?? User.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub);

        return Guid.TryParse(subClaim, out var userId) ? userId : null;
    }

    /// <summary>
    /// Lấy thông tin hồ sơ & cấu hình AI mặc định của người dùng hiện tại.
    /// Endpoint: GET /api/users/profile
    /// </summary>
    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile()
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId.Value);
        if (user == null)
        {
            return NotFound(new { message = "Không tìm thấy người dùng." });
        }

        return Ok(UserProfileResponse.FromUser(user));
    }

    /// <summary>
    /// Cập nhật thông tin hồ sơ cá nhân (FullName, Bio, AvatarUrl) và cấu hình AI mặc định (DefaultVoiceId, DefaultMood).
    /// Endpoint: PUT /api/users/profile
    /// </summary>
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var userId = GetCurrentUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId.Value);
        if (user == null)
        {
            return NotFound(new { message = "Không tìm thấy người dùng." });
        }

        if (request.FullName != null)
        {
            var trimmedName = request.FullName.Trim();
            if (string.IsNullOrWhiteSpace(trimmedName))
            {
                return BadRequest(new { message = "Tên hiển thị không được để trống." });
            }
            user.FullName = trimmedName;
        }

        if (request.Bio != null)
        {
            user.Bio = request.Bio.Trim();
        }

        if (request.AvatarUrl != null)
        {
            user.AvatarUrl = request.AvatarUrl.Trim();
        }

        if (request.DefaultVoiceId != null)
        {
            user.DefaultVoiceId = string.IsNullOrWhiteSpace(request.DefaultVoiceId)
                ? null
                : request.DefaultVoiceId.Trim();
        }

        if (request.DefaultMood != null)
        {
            user.DefaultMood = string.IsNullOrWhiteSpace(request.DefaultMood)
                ? null
                : request.DefaultMood.Trim();
        }

        await _context.SaveChangesAsync();

        _logger.LogInformation("Người dùng {UserId} đã cập nhật hồ sơ / cấu hình AI", user.Id);
        return Ok(new
        {
            success = true,
            message = "Cập nhật thông tin thành công.",
            user = UserProfileResponse.FromUser(user)
        });
    }

    /// <summary>
    /// Tải lên ảnh đại diện mới và lưu trữ trên Supabase Storage.
    /// Endpoint: POST /api/users/avatar
    /// </summary>
    [HttpPost("avatar")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadAvatar([FromForm] IFormFile file)
    {
        var userId = GetCurrentUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn tệp hình ảnh hợp lệ." });
        }

        if (file.Length > 5 * 1024 * 1024)
        {
            return BadRequest(new { message = "Kích thước ảnh tối đa là 5MB." });
        }

        var extension = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(extension) || !AllowedImageExtensions.Contains(extension))
        {
            return BadRequest(new { message = "Chỉ chấp nhận định dạng ảnh .jpg, .jpeg, .png, .webp hoặc .gif." });
        }

        if (!await HasValidImageMagicBytesAsync(file, extension))
        {
            return BadRequest(new { message = "Nội dung tệp ảnh không khớp với định dạng jpg/png/webp/gif hợp lệ." });
        }

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId.Value);
        if (user == null)
        {
            return NotFound(new { message = "Không tìm thấy người dùng." });
        }

        try
        {
            var previousAvatarUrl = user.AvatarUrl;
            var fileName = $"{user.Id:N}_{Guid.NewGuid():N}{extension.ToLowerInvariant()}";
            var avatarUrl = await _storageService.UploadFileAsync(file, "avatars", fileName, HttpContext.RequestAborted);

            user.AvatarUrl = avatarUrl;
            await _context.SaveChangesAsync();

            if (!string.IsNullOrWhiteSpace(previousAvatarUrl) && previousAvatarUrl != avatarUrl)
            {
                try
                {
                    await _storageService.DeleteFileAsync(previousAvatarUrl, HttpContext.RequestAborted);
                }
                catch (Exception cleanupEx)
                {
                    _logger.LogWarning(cleanupEx, "Không thể xóa avatar cũ {PreviousUrl}", previousAvatarUrl);
                }
            }

            return Ok(new
            {
                success = true,
                avatarUrl,
                message = "Tải ảnh đại diện lên thành công."
            });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "Lỗi cấu hình/kết nối Supabase Storage khi upload avatar cho {UserId}", userId);
            return StatusCode(500, new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi upload avatar cho người dùng {UserId}", userId);
            return StatusCode(500, new { message = "Không thể lưu ảnh đại diện. Vui lòng thử lại." });
        }
    }

    public static async Task<bool> HasValidImageMagicBytesAsync(IFormFile file, string extension)
    {
        if (file == null || file.Length < 3)
        {
            return false;
        }

        var header = new byte[12];
        await using var stream = file.OpenReadStream();
        int read = await stream.ReadAsync(header.AsMemory(0, header.Length));
        return HasValidImageMagicBytes(header.AsSpan(0, read), extension);
    }

    public static bool HasValidImageMagicBytes(ReadOnlySpan<byte> header, string extension)
    {
        var ext = extension.ToLowerInvariant();
        return ext switch
        {
            ".jpg" or ".jpeg" => header.Length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,
            ".png" => header.Length >= 8 && header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47
                      && header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A,
            ".gif" => header.Length >= 6 && header[0] == (byte)'G' && header[1] == (byte)'I' && header[2] == (byte)'F'
                      && header[3] == (byte)'8' && (header[4] == (byte)'7' || header[4] == (byte)'9') && header[5] == (byte)'a',
            ".webp" => header.Length >= 12 && header[0] == (byte)'R' && header[1] == (byte)'I' && header[2] == (byte)'F' && header[3] == (byte)'F'
                       && header[8] == (byte)'W' && header[9] == (byte)'E' && header[10] == (byte)'B' && header[11] == (byte)'P',
            _ => false
        };
    }
}
