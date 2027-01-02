namespace VibeScript.Api.Models;

public class UserAdminDto
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
    public int Credits { get; set; }
    public int DailyLoginCount { get; set; }
    public DateTime? LastLoginDate { get; set; }
    public DateTime CreatedAt { get; set; }

    // Onboarding info
    public string? PreferredLanguage { get; set; }
    public string? ReferralSource { get; set; }
    public string? UseCase { get; set; }
    public string? Purposes { get; set; }
    public bool HasAcceptedTerms { get; set; }
    public bool SurveyCompleted { get; set; }
    public bool OnboardingCompleted { get; set; }
    public bool IsLocked { get; set; }
}

public class UserActivityDto
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string ActionType { get; set; } = string.Empty;
    public string? Details { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class UserDetailAdminDto : UserAdminDto
{
    public List<UserActivityDto> RecentActivities { get; set; } = new();
}

public class AdminStatsDto
{
    public int TotalUsers { get; set; }
    public int NewUsersToday { get; set; }
    public int PremiumUsers { get; set; }
    public int AdminUsers { get; set; }
    public int FreeUsers { get; set; }
    public int LockedUsers { get; set; }
    public int TotalActivities { get; set; }
}

public class UpdateUserRoleRequest
{
    public string Role { get; set; } = string.Empty;
}

public class PagedResult<T>
{
    public List<T> Items { get; set; } = new();
    public int Total { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalPages { get; set; }
}

public class AdminAuditLogDto
{
    public Guid Id { get; set; }
    public DateTime CreatedAt { get; set; }
    public Guid ActorUserId { get; set; }
    public string ActorEmail { get; set; } = string.Empty;
    public string ActorName { get; set; } = string.Empty;
    public string ActionType { get; set; } = string.Empty;
    public object? Details { get; set; }
}
