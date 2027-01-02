using System.Security.Claims;
using System.Text;
using System.Text.Json;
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
    /// Lấy danh sách người dùng có phân trang và bộ lọc (Chỉ dành cho Admin).
    /// Endpoint: GET /api/admin/users?page=1&amp;pageSize=20&amp;search=...&amp;role=...&amp;locked=...&amp;onboardingCompleted=...
    /// </summary>
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? role = null,
        [FromQuery] bool? locked = null,
        [FromQuery] bool? onboardingCompleted = null,
        CancellationToken ct = default)
    {
        try
        {
            if (page < 1) page = 1;
            if (pageSize < 1) pageSize = 20;
            if (pageSize > 100) pageSize = 100;

            var query = BuildFilteredUsersQuery(search, role, locked, onboardingCompleted);

            var total = await query.CountAsync(ct);
            var totalPages = total == 0 ? 1 : (int)Math.Ceiling(total / (double)pageSize);
            if (page > totalPages) page = totalPages;

            var items = await query
                .OrderByDescending(u => u.CreatedAt)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(u => new UserAdminDto
                {
                    Id = u.Id,
                    Email = u.Email,
                    FullName = u.FullName,
                    Role = u.Role,
                    Credits = u.Credits,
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
                .ToListAsync(ct);

            return Ok(new PagedResult<UserAdminDto>
            {
                Items = items,
                Total = total,
                Page = page,
                PageSize = pageSize,
                TotalPages = totalPages
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy danh sách người dùng cho Admin");
            return StatusCode(500, new { message = "Không thể lấy danh sách người dùng." });
        }
    }

    /// <summary>
    /// Xuất danh sách người dùng theo bộ lọc hiện tại ra file CSV UTF-8 BOM (Chỉ dành cho Admin).
    /// Endpoint: GET /api/admin/users/export?search=...&amp;role=...&amp;locked=...&amp;onboardingCompleted=...
    /// </summary>
    [HttpGet("users/export")]
    public async Task<IActionResult> ExportUsersCsv(
        [FromQuery] string? search = null,
        [FromQuery] string? role = null,
        [FromQuery] bool? locked = null,
        [FromQuery] bool? onboardingCompleted = null,
        CancellationToken ct = default)
    {
        try
        {
            var users = await BuildFilteredUsersQuery(search, role, locked, onboardingCompleted)
                .OrderByDescending(u => u.CreatedAt)
                .Select(u => new
                {
                    u.Id,
                    u.Email,
                    u.FullName,
                    u.Role,
                    u.Credits,
                    u.IsLocked,
                    u.CreatedAt,
                    u.LastLoginDate,
                    u.SurveyCompleted,
                    u.OnboardingCompleted
                })
                .ToListAsync(ct);

            var sb = new StringBuilder();
            // UTF-8 BOM for proper Vietnamese diacritics in Excel
            sb.Append('\uFEFF');
            sb.AppendLine("Id,Email,FullName,Role,Credits,IsLocked,CreatedAt,LastLoginDate,SurveyCompleted,OnboardingCompleted");

            foreach (var u in users)
            {
                sb.Append(EscapeCsv(u.Id.ToString())).Append(',');
                sb.Append(EscapeCsv(u.Email)).Append(',');
                sb.Append(EscapeCsv(u.FullName)).Append(',');
                sb.Append(EscapeCsv(u.Role)).Append(',');
                sb.Append(u.Credits).Append(',');
                sb.Append(u.IsLocked ? "true" : "false").Append(',');
                sb.Append(EscapeCsv(u.CreatedAt.ToString("O"))).Append(',');
                sb.Append(EscapeCsv(u.LastLoginDate?.ToString("O") ?? string.Empty)).Append(',');
                sb.Append(u.SurveyCompleted ? "true" : "false").Append(',');
                sb.AppendLine(u.OnboardingCompleted ? "true" : "false");
            }

            var bytes = Encoding.UTF8.GetBytes(sb.ToString());
            var fileName = $"farnese-users-{DateTime.UtcNow:yyyy-MM-dd}.csv";

            await WriteAuditLogAsync(
                GetCurrentAdminId(),
                "ADMIN_EXPORT_USERS",
                new
                {
                    search = string.IsNullOrWhiteSpace(search) ? null : search.Trim(),
                    role = string.IsNullOrWhiteSpace(role) ? null : role.Trim(),
                    locked,
                    onboardingCompleted,
                    exportedCount = users.Count
                },
                ct);

            return File(bytes, "text/csv; charset=utf-8", fileName);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi xuất CSV danh sách người dùng cho Admin");
            return StatusCode(500, new { message = "Không thể xuất file CSV người dùng." });
        }
    }

    private IQueryable<User> BuildFilteredUsersQuery(
        string? search,
        string? role,
        bool? locked,
        bool? onboardingCompleted)
    {
        var query = _context.Users.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                (u.Email != null && u.Email.ToLower().Contains(term)) ||
                (u.FullName != null && u.FullName.ToLower().Contains(term)));
        }

        if (!string.IsNullOrWhiteSpace(role) && !string.Equals(role.Trim(), "all", StringComparison.OrdinalIgnoreCase))
        {
            var normalizedRole = role.Trim().ToLower();
            query = query.Where(u => u.Role != null && u.Role.ToLower() == normalizedRole);
        }

        if (locked.HasValue)
        {
            query = query.Where(u => u.IsLocked == locked.Value);
        }

        if (onboardingCompleted.HasValue)
        {
            query = query.Where(u => u.OnboardingCompleted == onboardingCompleted.Value);
        }

        return query;
    }

    private static string EscapeCsv(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return string.Empty;

        // Guard against spreadsheet formula injection
        var sanitized = value;
        if (sanitized[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            sanitized = "'" + sanitized;
        }

        if (sanitized.IndexOfAny(new[] { ',', '"', '\n', '\r' }) >= 0)
        {
            return "\"" + sanitized.Replace("\"", "\"\"") + "\"";
        }

        return sanitized;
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

    private async Task WriteAuditLogAsync(
        Guid? actorUserId,
        string actionType,
        object details,
        CancellationToken ct = default)
    {
        if (!actorUserId.HasValue)
        {
            _logger.LogWarning("Bỏ qua ghi audit log {ActionType} vì không xác định được actorUserId.", actionType);
            return;
        }

        try
        {
            var entry = new UserActivity
            {
                UserId = actorUserId.Value,
                ActionType = actionType,
                Details = JsonSerializer.Serialize(details),
                CreatedAt = DateTime.UtcNow
            };
            _context.UserActivities.Add(entry);
            await _context.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể ghi audit log {ActionType} cho admin {AdminId}", actionType, actorUserId);
        }
    }

    private static object? TryParseDetails(string? details)
    {
        if (string.IsNullOrWhiteSpace(details))
            return null;

        try
        {
            using var doc = JsonDocument.Parse(details);
            return doc.RootElement.Clone();
        }
        catch
        {
            return details;
        }
    }

    /// <summary>
    /// Lấy danh sách nhật ký thao tác Admin có phân trang và bộ lọc (Chỉ dành cho Admin).
    /// Endpoint: GET /api/admin/audit-logs?page=1&amp;pageSize=20&amp;search=...&amp;actionType=...&amp;from=...&amp;to=...
    /// </summary>
    [HttpGet("audit-logs")]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? actionType = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        CancellationToken ct = default)
    {
        try
        {
            if (page < 1) page = 1;
            if (pageSize < 1) pageSize = 20;
            if (pageSize > 100) pageSize = 100;

            var query = _context.UserActivities
                .AsNoTracking()
                .Where(a => a.ActionType.StartsWith("ADMIN_"));

            if (!string.IsNullOrWhiteSpace(actionType) &&
                !string.Equals(actionType.Trim(), "all", StringComparison.OrdinalIgnoreCase))
            {
                var normalizedAction = actionType.Trim().ToUpperInvariant();
                query = query.Where(a => a.ActionType.ToUpper() == normalizedAction);
            }

            if (from.HasValue)
            {
                var fromUtc = from.Value.Kind == DateTimeKind.Unspecified
                    ? DateTime.SpecifyKind(from.Value, DateTimeKind.Utc)
                    : from.Value.ToUniversalTime();
                query = query.Where(a => a.CreatedAt >= fromUtc);
            }

            if (to.HasValue)
            {
                var toUtc = to.Value.Kind == DateTimeKind.Unspecified
                    ? DateTime.SpecifyKind(to.Value, DateTimeKind.Utc)
                    : to.Value.ToUniversalTime();
                // If date-only midnight was passed, include the full day
                if (toUtc.TimeOfDay == TimeSpan.Zero)
                {
                    toUtc = toUtc.AddDays(1).AddTicks(-1);
                }
                query = query.Where(a => a.CreatedAt <= toUtc);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLower();
                var matchingActorIds = await _context.Users
                    .AsNoTracking()
                    .Where(u =>
                        (u.Email != null && u.Email.ToLower().Contains(term)) ||
                        (u.FullName != null && u.FullName.ToLower().Contains(term)))
                    .Select(u => u.Id)
                    .ToListAsync(ct);

                query = query.Where(a =>
                    a.ActionType.ToLower().Contains(term) ||
                    (a.Details != null && a.Details.ToLower().Contains(term)) ||
                    matchingActorIds.Contains(a.UserId));
            }

            var total = await query.CountAsync(ct);
            var totalPages = total == 0 ? 1 : (int)Math.Ceiling(total / (double)pageSize);
            if (page > totalPages) page = totalPages;

            var logs = await query
                .OrderByDescending(a => a.CreatedAt)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync(ct);

            var actorIds = logs.Select(l => l.UserId).Distinct().ToList();
            var actorMap = await _context.Users
                .AsNoTracking()
                .Where(u => actorIds.Contains(u.Id))
                .Select(u => new { u.Id, u.Email, u.FullName })
                .ToDictionaryAsync(u => u.Id, ct);

            var items = logs.Select(l =>
            {
                actorMap.TryGetValue(l.UserId, out var actor);
                return new AdminAuditLogDto
                {
                    Id = l.Id,
                    CreatedAt = l.CreatedAt,
                    ActorUserId = l.UserId,
                    ActorEmail = actor?.Email ?? string.Empty,
                    ActorName = actor?.FullName ?? string.Empty,
                    ActionType = l.ActionType,
                    Details = TryParseDetails(l.Details)
                };
            }).ToList();

            return Ok(new PagedResult<AdminAuditLogDto>
            {
                Items = items,
                Total = total,
                Page = page,
                PageSize = pageSize,
                TotalPages = totalPages
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy nhật ký thao tác Admin");
            return StatusCode(500, new { message = "Không thể lấy nhật ký thao tác Admin." });
        }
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

            var targetUser = await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == id)
                .Select(u => new { u.Email, u.FullName })
                .FirstOrDefaultAsync();
            await WriteAuditLogAsync(
                currentAdminId,
                "ADMIN_LOCK_USER",
                new
                {
                    targetUserId = id,
                    targetEmail = targetUser?.Email ?? string.Empty
                });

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

            var targetUser = await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == id)
                .Select(u => new { u.Email, u.FullName })
                .FirstOrDefaultAsync();
            await WriteAuditLogAsync(
                GetCurrentAdminId(),
                "ADMIN_UNLOCK_USER",
                new
                {
                    targetUserId = id,
                    targetEmail = targetUser?.Email ?? string.Empty
                });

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

            var oldRole = user.Role;
            user.Role = normalizedRole;
            await _context.SaveChangesAsync();

            _logger.LogInformation("Admin đã đổi Role của user {Email} thành {Role}", user.Email, user.Role);

            await WriteAuditLogAsync(
                GetCurrentAdminId(),
                "ADMIN_CHANGE_ROLE",
                new
                {
                    targetUserId = user.Id,
                    targetEmail = user.Email,
                    oldRole,
                    newRole = user.Role
                });

            return Ok(new
            {
                message = "Cập nhật quyền thành công.",
                user = new UserAdminDto
                {
                    Id = user.Id,
                    Email = user.Email,
                    FullName = user.FullName,
                    Role = user.Role,
                    Credits = user.Credits,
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
