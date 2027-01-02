namespace VibeScript.Api.Models;

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "Free";
    public string? GoogleId { get; set; }
    public int DailyLoginCount { get; set; } = 0;
    public DateTime? LastLoginDate { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Onboarding fields
    public bool HasAcceptedTerms { get; set; } = false;
    public string? PreferredLanguage { get; set; } = "vi";
    public string? ReferralSource { get; set; }
    public bool SurveyCompleted { get; set; } = false;
    public bool OnboardingCompleted { get; set; } = false;
    public string? UseCase { get; set; }
    public string? Purposes { get; set; }

    // Account status & credits
    public bool IsLocked { get; set; } = false;
    public int Credits { get; set; } = 150;

    // Profile & AI default preferences
    public string? AvatarUrl { get; set; }
    public string? Bio { get; set; }
    public string? DefaultVoiceId { get; set; }
    public string? DefaultMood { get; set; }

    // Navigation properties
    public virtual ICollection<UserActivity> Activities { get; set; } = new List<UserActivity>();
}
