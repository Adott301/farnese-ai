using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public class AdminService : IAdminService
{
    private readonly AppDbContext _context;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<AdminService> _logger;

    public AdminService(
        AppDbContext context,
        IServiceScopeFactory scopeFactory,
        ILogger<AdminService> logger)
    {
        _context = context;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    /// <summary>
    /// Lấy chi tiết thông tin người dùng kèm 10 hoạt động gần nhất.
    /// </summary>
    public async Task<UserDetailAdminDto?> GetUserDetailAsync(Guid userId)
    {
        var user = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId);

        if (user == null)
        {
            return null;
        }

        var activities = await _context.UserActivities
            .AsNoTracking()
            .Where(a => a.UserId == userId)
            .OrderByDescending(a => a.CreatedAt)
            .Take(10)
            .Select(a => new UserActivityDto
            {
                Id = a.Id,
                UserId = a.UserId,
                ActionType = a.ActionType,
                Details = a.Details,
                CreatedAt = a.CreatedAt
            })
            .ToListAsync();

        return new UserDetailAdminDto
        {
            Id = user.Id,
            Email = user.Email,
            FullName = user.FullName,
            Role = user.Role,
            DailyLoginCount = user.DailyLoginCount,
            LastLoginDate = user.LastLoginDate,
            CreatedAt = user.CreatedAt,
            PreferredLanguage = user.PreferredLanguage,
            ReferralSource = user.ReferralSource,
            UseCase = user.UseCase,
            Purposes = user.Purposes,
            HasAcceptedTerms = user.HasAcceptedTerms,
            SurveyCompleted = user.SurveyCompleted,
            OnboardingCompleted = user.OnboardingCompleted,
            IsLocked = user.IsLocked,
            RecentActivities = activities
        };
    }

    /// <summary>
    /// Thống kê tổng quan hệ thống: Tổng số user, số user mới trong ngày, số user Premium, Admin.
    /// </summary>
    public async Task<AdminStatsDto> GetStatsAsync()
    {
        var todayUtc = DateTime.UtcNow.Date;

        var totalUsers = await _context.Users.CountAsync();
        var newUsersToday = await _context.Users.CountAsync(u => u.CreatedAt >= todayUtc);
        var premiumUsers = await _context.Users.CountAsync(u => u.Role == "Premium");
        var adminUsers = await _context.Users.CountAsync(u => u.Role == "Admin");
        var freeUsers = await _context.Users.CountAsync(u => u.Role == "Free");
        var lockedUsers = await _context.Users.CountAsync(u => u.IsLocked);
        var totalActivities = await _context.UserActivities.CountAsync();

        return new AdminStatsDto
        {
            TotalUsers = totalUsers,
            NewUsersToday = newUsersToday,
            PremiumUsers = premiumUsers,
            AdminUsers = adminUsers,
            FreeUsers = freeUsers,
            LockedUsers = lockedUsers,
            TotalActivities = totalActivities
        };
    }

    /// <summary>
    /// Ghi log hoạt động người dùng (sử dụng ScopeFactory để an toàn tuyệt đối khi chạy bất đồng bộ / fire-and-forget).
    /// </summary>
    public async Task LogActivityAsync(Guid userId, string actionType, string details)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var activity = new UserActivity
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                ActionType = actionType,
                Details = details,
                CreatedAt = DateTime.UtcNow
            };

            db.UserActivities.Add(activity);
            await db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi ghi UserActivity cho User {UserId}, Action: {ActionType}", userId, actionType);
        }
    }

    /// <summary>
    /// Khóa hoặc mở khóa tài khoản người dùng.
    /// </summary>
    public async Task<bool> SetLockStatusAsync(Guid userId, bool isLocked, Guid? currentAdminId = null)
    {
        if (isLocked && currentAdminId.HasValue && userId == currentAdminId.Value)
        {
            throw new InvalidOperationException("Bạn không thể tự khóa tài khoản của chính mình.");
        }

        var user = await _context.Users.FindAsync(userId);
        if (user == null)
        {
            return false;
        }

        user.IsLocked = isLocked;
        await _context.SaveChangesAsync();
        return true;
    }
}

