using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface IAuthService
{
    Task<AuthResponse> RegisterAsync(RegisterRequest request);
    Task<AuthResponse> LoginAsync(LoginRequest request);
    Task<AuthResponse> GoogleLoginAsync(GoogleLoginRequest request);
    Task RequestPasswordResetAsync(string email, string? locale = null, CancellationToken cancellationToken = default);
    Task<bool> VerifyPasswordResetTokenAsync(string email, string token, CancellationToken cancellationToken = default);
    Task<(bool Success, string Message)> ResetPasswordAsync(string email, string token, string newPassword, CancellationToken cancellationToken = default);
}

