using System.ComponentModel.DataAnnotations;

namespace VibeScript.Api.Models;

public class RegisterRequest
{
    [Required(ErrorMessage = "Email không được để trống")]
    [EmailAddress(ErrorMessage = "Email không hợp lệ")]
    public string Email { get; set; } = string.Empty;

    [Required(ErrorMessage = "Mật khẩu không được để trống")]
    [MinLength(6, ErrorMessage = "Mật khẩu phải có ít nhất 6 ký tự")]
    public string Password { get; set; } = string.Empty;

    [Required(ErrorMessage = "Họ tên không được để trống")]
    public string FullName { get; set; } = string.Empty;
}

public class LoginRequest
{
    [Required(ErrorMessage = "Email không được để trống")]
    [EmailAddress(ErrorMessage = "Email không hợp lệ")]
    public string Email { get; set; } = string.Empty;

    [Required(ErrorMessage = "Mật khẩu không được để trống")]
    public string Password { get; set; } = string.Empty;
}

public class GoogleLoginRequest
{
    [Required(ErrorMessage = "Email không được để trống")]
    [EmailAddress(ErrorMessage = "Email không hợp lệ")]
    public string Email { get; set; } = string.Empty;

    public string FullName { get; set; } = string.Empty;

    [Required(ErrorMessage = "GoogleId không được để trống")]
    public string GoogleId { get; set; } = string.Empty;
}

public class SurveyInfoRequest
{
    public string? FullName { get; set; }
    public string? PreferredLanguage { get; set; }
    public string? ReferralSource { get; set; }
}

public class SurveyUseCaseRequest
{
    public string? UseCase { get; set; }
}

public class SurveyPurposesRequest
{
    public List<string>? Purposes { get; set; }
}

public class UserProfileResponse
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "Free";
    public bool HasAcceptedTerms { get; set; }
    public string? PreferredLanguage { get; set; }
    public string? ReferralSource { get; set; }
    public bool SurveyCompleted { get; set; }
    public bool OnboardingCompleted { get; set; }
    public string? UseCase { get; set; }
    public string? Purposes { get; set; }
    public bool IsLocked { get; set; }
    public int Credits { get; set; }
    public string? AvatarUrl { get; set; }
    public string? Bio { get; set; }
    public string? DefaultVoiceId { get; set; }
    public string? DefaultMood { get; set; }
    public DateTime CreatedAt { get; set; }

    public static UserProfileResponse FromUser(User user) => new()
    {
        Id = user.Id,
        Email = user.Email,
        FullName = user.FullName,
        Role = user.Role,
        HasAcceptedTerms = user.HasAcceptedTerms,
        PreferredLanguage = user.PreferredLanguage,
        ReferralSource = user.ReferralSource,
        SurveyCompleted = user.SurveyCompleted,
        OnboardingCompleted = user.OnboardingCompleted,
        UseCase = user.UseCase,
        Purposes = user.Purposes,
        IsLocked = user.IsLocked,
        Credits = user.Credits,
        AvatarUrl = user.AvatarUrl,
        Bio = user.Bio,
        DefaultVoiceId = user.DefaultVoiceId,
        DefaultMood = user.DefaultMood,
        CreatedAt = user.CreatedAt
    };
}

public class UpdateProfileRequest
{
    [MaxLength(256, ErrorMessage = "Tên hiển thị tối đa 256 ký tự")]
    public string? FullName { get; set; }

    [MaxLength(1000, ErrorMessage = "Tiểu sử tối đa 1000 ký tự")]
    public string? Bio { get; set; }

    [MaxLength(500)]
    public string? AvatarUrl { get; set; }

    [MaxLength(100)]
    public string? DefaultVoiceId { get; set; }

    [MaxLength(50)]
    public string? DefaultMood { get; set; }
}

public class ChangePasswordRequest
{
    [Required(ErrorMessage = "Mật khẩu hiện tại không được để trống")]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required(ErrorMessage = "Mật khẩu mới không được để trống")]
    [MinLength(6, ErrorMessage = "Mật khẩu mới phải có ít nhất 6 ký tự")]
    public string NewPassword { get; set; } = string.Empty;
}

public class ForgotPasswordRequest
{
    [Required(ErrorMessage = "Email không được để trống")]
    [EmailAddress(ErrorMessage = "Email không hợp lệ")]
    public string Email { get; set; } = string.Empty;

    [MaxLength(16)]
    public string? Locale { get; set; }
}

public class ResetPasswordRequest
{
    [Required(ErrorMessage = "Email không được để trống")]
    [EmailAddress(ErrorMessage = "Email không hợp lệ")]
    public string Email { get; set; } = string.Empty;

    [Required(ErrorMessage = "Token đặt lại mật khẩu không được để trống")]
    public string Token { get; set; } = string.Empty;

    [Required(ErrorMessage = "Mật khẩu mới không được để trống")]
    [MinLength(8, ErrorMessage = "Mật khẩu mới phải có ít nhất 8 ký tự")]
    public string NewPassword { get; set; } = string.Empty;
}

public class AuthResponse
{
    public string Token { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "Free";
    public bool IsLocked { get; set; }
    public int Credits { get; set; }
    public bool HasAcceptedTerms { get; set; }
    public string? PreferredLanguage { get; set; }
    public string? ReferralSource { get; set; }
    public bool SurveyCompleted { get; set; }
    public bool OnboardingCompleted { get; set; }
    public string? UseCase { get; set; }
    public string? Purposes { get; set; }
    public string? AvatarUrl { get; set; }
    public string? Bio { get; set; }
    public string? DefaultVoiceId { get; set; }
    public string? DefaultMood { get; set; }
}
