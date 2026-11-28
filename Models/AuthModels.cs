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
    public DateTime CreatedAt { get; set; }
}

public class AuthResponse
{
    public string Token { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Role { get; set; } = "Free";
    public bool IsLocked { get; set; }
    public bool HasAcceptedTerms { get; set; }
    public string? PreferredLanguage { get; set; }
    public string? ReferralSource { get; set; }
    public bool SurveyCompleted { get; set; }
    public bool OnboardingCompleted { get; set; }
    public string? UseCase { get; set; }
    public string? Purposes { get; set; }
}
