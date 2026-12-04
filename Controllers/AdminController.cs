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
[Authorize(Roles = "Admin")]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IAdminService _adminService;
    private readonly ILogger<AdminController> _logger;

    public AdminController(
        AppDbContext context,
        IAdminService adminService,
        ILogger<AdminController> logger)
    {
        _context = context;
        _adminService = adminService;
        _logger = logger;
    }

    /// <summary>
    /// Lấy danh sách toàn bộ người dùng trong hệ thống (Chỉ dành cho Admin).
    /// </summary>
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers()
    {
        try
        {
            var users = await _context.Users
                .AsNoTracking()
                .OrderByDescending(u => u.CreatedAt)
                .Select(u => new UserAdminDto
                {
                    Id = u.Id,
                    Email = u.Email,
                    FullName = u.FullName,
                    Role = u.Role,
                    DailyLoginCount = u.DailyLoginCount,
                    LastLoginDate = u.LastLoginDate,
                    CreatedAt = u.CreatedAt,
                    PreferredLanguage = u.PreferredLanguage,
                    ReferralSource = u.ReferralSource,
                    UseCase = u.UseCase,
                    Purposes = u.Purposes,
                    HasAcceptedTerms = u.HasAcceptedTerms,
                    SurveyCompleted = u.SurveyCompleted,
                    OnboardingCompleted = u.OnboardingCompleted,
                    IsLocked = u.IsLocked
                })
                .ToListAsync();

            return Ok(users);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy danh sách người dùng cho Admin");
            return StatusCode(500, new { message = "Không thể lấy danh sách người dùng." });
        }
    }

    /// <summary>
    /// Lấy thông tin chi tiết một người dùng kèm 10 hoạt động gần nhất (Chỉ dành cho Admin).
    /// Endpoint: GET /api/admin/users/{id}
    /// </summary>
    [HttpGet("users/{id:guid}")]
    public async Task<IActionResult> GetUserDetail(Guid id)
    {
        try
        {
            var userDetail = await _adminService.GetUserDetailAsync(id);
            if (userDetail == null)
            {
                return NotFound(new { message = "Không tìm thấy người dùng." });
            }

            return Ok(userDetail);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy chi tiết người dùng {UserId}", id);
            return StatusCode(500, new { message = "Không thể lấy thông tin chi tiết người dùng." });
        }
    }

    /// <summary>
    /// Lấy thống kê tổng quan hệ thống (Chỉ dành cho Admin).
    /// Endpoint: GET /api/admin/stats
    /// </summary>
    [HttpGet("stats")]
    public async Task<IActionResult> GetStats()
    {
        try
        {
            var stats = await _adminService.GetStatsAsync();
            return Ok(stats);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy thống kê hệ thống");
            return StatusCode(500, new { message = "Không thể lấy thống kê hệ thống." });
        }
    }

    private Guid? GetCurrentAdminId()
    {
        var subClaim = User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue("sub")
                    ?? User.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub);

        return Guid.TryParse(subClaim, out var adminId) ? adminId : null;
    }

    /// <summary>
    /// Khóa tài khoản người dùng (Chỉ dành cho Admin).
    /// Endpoint: POST /api/admin/users/{id}/lock
    /// </summary>
    [HttpPost("users/{id:guid}/lock")]
    public async Task<IActionResult> LockUser(Guid id)
    {
        try
        {
            var currentAdminId = GetCurrentAdminId();
            var success = await _adminService.SetLockStatusAsync(id, true, currentAdminId);
            if (!success)
            {
                return NotFound(new { message = "Không tìm thấy người dùng." });
            }

            _logger.LogInformation("Admin đã khóa tài khoản của User {UserId}", id);
            return Ok(new { message = "Đã khóa tài khoản thành công." });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi khóa tài khoản {UserId}", id);
            return StatusCode(500, new { message = "Không thể khóa tài khoản người dùng." });
        }
    }

    /// <summary>
    /// Mở khóa tài khoản người dùng (Chỉ dành cho Admin).
    /// Endpoint: POST /api/admin/users/{id}/unlock
    /// </summary>
    [HttpPost("users/{id:guid}/unlock")]
    public async Task<IActionResult> UnlockUser(Guid id)
    {
        try
        {
            var success = await _adminService.SetLockStatusAsync(id, false);
            if (!success)
            {
                return NotFound(new { message = "Không tìm thấy người dùng." });
            }

            _logger.LogInformation("Admin đã mở khóa tài khoản của User {UserId}", id);
            return Ok(new { message = "Đã mở khóa tài khoản thành công." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi mở khóa tài khoản {UserId}", id);
            return StatusCode(500, new { message = "Không thể mở khóa tài khoản người dùng." });
        }
    }

    /// <summary>
    /// Cập nhật Role cho một người dùng (Chỉ dành cho Admin).
    /// </summary>
    [HttpPut("users/{id:guid}/role")]
    public async Task<IActionResult> UpdateUserRole(Guid id, [FromBody] UpdateUserRoleRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Role))
        {
            return BadRequest(new { message = "Role không được để trống." });
        }

        var normalizedRole = request.Role.Trim();
        var allowedRoles = new[] { "Free", "Premium", "Admin" };
        if (!allowedRoles.Contains(normalizedRole, StringComparer.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Role không hợp lệ. Chỉ chấp nhận: Free, Premium, Admin." });
        }

        try
        {
            var user = await _context.Users.FindAsync(id);
            if (user == null)
            {
                return NotFound(new { message = "Không tìm thấy người dùng." });
            }

            user.Role = normalizedRole;
            await _context.SaveChangesAsync();

            _logger.LogInformation("Admin đã đổi Role của user {Email} thành {Role}", user.Email, user.Role);

            return Ok(new
            {
                message = "Cập nhật quyền thành công.",
                user = new UserAdminDto
                {
                    Id = user.Id,
                    Email = user.Email,
                    FullName = user.FullName,
                    Role = user.Role,
                    CreatedAt = user.CreatedAt,
                    PreferredLanguage = user.PreferredLanguage,
                    ReferralSource = user.ReferralSource,
                    UseCase = user.UseCase,
                    Purposes = user.Purposes,
                    HasAcceptedTerms = user.HasAcceptedTerms,
                    SurveyCompleted = user.SurveyCompleted,
                    OnboardingCompleted = user.OnboardingCompleted,
                    IsLocked = user.IsLocked
                }
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi cập nhật role cho user id {Id}", id);
            return StatusCode(500, new { message = "Không thể cập nhật quyền người dùng." });
        }
    }
}
