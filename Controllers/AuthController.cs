using System.Security.Claims;
using Google.Apis.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private static readonly object RateLimitLock = new();
    private const int ForgotPasswordMaxRequests = 3;
    private static readonly TimeSpan ForgotPasswordWindow = TimeSpan.FromMinutes(15);

    private readonly IAuthService _authService;
    private readonly AppDbContext _context;
    private readonly IMemoryCache _cache;
    private readonly IConfiguration _configuration;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        IAuthService authService,
        AppDbContext context,
        IMemoryCache cache,
        IConfiguration configuration,
        ILogger<AuthController> logger)
    {
        _authService = authService;
        _context = context;
        _cache = cache;
        _configuration = configuration;
        _logger = logger;
    }

    public sealed class GoogleTokenLoginRequest
    {
        public string IdToken { get; set; } = string.Empty;
    }

    private Guid? GetCurrentUserId()
    {
        var subClaim = User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue("sub")
                    ?? User.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub);

        if (Guid.TryParse(subClaim, out var userId))
        {
            return userId;
        }

        return null;
    }

    /// <summary>
    /// Đăng ký tài khoản người dùng mới.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        try
        {
            var result = await _authService.RegisterAsync(request);
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "InvalidOperationException trong GoogleLogin ({Email}): {Inner}", request.Email, ex.InnerException?.Message);
            return BadRequest(new { message = ex.InnerException?.Message ?? ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi xảy ra trong quá trình đăng ký tài khoản: {Email}", request.Email);
            return StatusCode(500, new { message = "Đã xảy ra lỗi trong quá trình đăng ký tài khoản." });
        }
    }

    /// <summary>
    /// Đăng nhập tài khoản và nhận JWT Token.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        try
        {
            var result = await _authService.LoginAsync(request);
            return Ok(result);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "InvalidOperationException trong GoogleLogin ({Email}): {Inner}", request.Email, ex.InnerException?.Message);
            return BadRequest(new { message = ex.InnerException?.Message ?? ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi xảy ra trong quá trình đăng nhập: {Email}", request.Email);
            return StatusCode(500, new { message = "Đã xảy ra lỗi trong quá trình đăng nhập." });
        }
    }

    /// <summary>
    /// Đăng nhập hoặc tạo mới tài khoản qua Google OAuth bằng cách xác thực Google ID Token (JWT) phía server.
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("google-login")]
    public async Task<IActionResult> GoogleLogin([FromBody] GoogleTokenLoginRequest? request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.IdToken))
        {
            return Unauthorized(new { message = "Thiếu Google ID token (idToken)." });
        }

        var googleClientId = _configuration["Google:ClientId"];
        if (string.IsNullOrWhiteSpace(googleClientId))
        {
            _logger.LogError("Thiếu cấu hình Google:ClientId — không thể xác thực Google ID token.");
            return StatusCode(500, new { message = "Hệ thống chưa cấu hình Google:ClientId." });
        }

        GoogleJsonWebSignature.Payload payload;
        try
        {
            payload = await GoogleJsonWebSignature.ValidateAsync(
                request.IdToken.Trim(),
                new GoogleJsonWebSignature.ValidationSettings
                {
                    Audience = new[] { googleClientId.Trim() }
                });
        }
        catch (InvalidJwtException ex)
        {
            _logger.LogWarning(ex, "Từ chối Google ID token không hợp lệ / hết hạn / sai audience.");
            return Unauthorized(new { message = "Google ID token không hợp lệ, đã hết hạn hoặc sai audience." });
        }
        catch (Exception ex) when (ex is ArgumentException
                                   or FormatException
                                   or System.Text.Json.JsonException
                                   or Newtonsoft.Json.JsonException)
        {
            _logger.LogWarning(ex, "Từ chối Google ID token sai định dạng ({ErrorType}).", ex.GetType().Name);
            return Unauthorized(new { message = "Google ID token không hợp lệ, đã hết hạn hoặc sai audience." });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi khi xác thực Google ID token ({ErrorType}).", ex.GetType().Name);
            return Unauthorized(new { message = "Google ID token không hợp lệ, đã hết hạn hoặc sai audience." });
        }

        if (!payload.EmailVerified ||
            string.IsNullOrWhiteSpace(payload.Email) ||
            string.IsNullOrWhiteSpace(payload.Subject))
        {
            _logger.LogWarning("Google ID token thiếu email đã xác thực hoặc sub.");
            return Unauthorized(new { message = "Tài khoản Google chưa xác thực email hoặc thiếu định danh (sub)." });
        }

        try
        {
            var verifiedRequest = new GoogleLoginRequest
            {
                Email = payload.Email.Trim(),
                GoogleId = payload.Subject.Trim(),
                FullName = payload.Name?.Trim() ?? string.Empty
            };
            var result = await _authService.GoogleLoginAsync(verifiedRequest);
            return Ok(result);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "InvalidOperationException trong GoogleLogin ({Email}): {Inner}", payload.Email, ex.InnerException?.Message);
            return BadRequest(new { message = ex.InnerException?.Message ?? ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi xảy ra trong quá trình đăng nhập Google: {Email}", payload.Email);
            return StatusCode(500, new { message = "Đã xảy ra lỗi trong quá trình xử lý đăng nhập Google." });
        }
    }

    /// <summary>
    /// Lấy thông tin tài khoản hiện tại kèm trạng thái Onboarding.
    /// GET: /api/auth/me
    /// </summary>
    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> GetCurrentUser()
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

        if (user.IsLocked)
        {
            return Unauthorized(new { message = "Tài khoản đã bị khóa. Vui lòng liên hệ Admin." });
        }

        return Ok(UserProfileResponse.FromUser(user));
    }

    /// <summary>
    /// Cập nhật chấp nhận điều khoản (HasAcceptedTerms = true).
    /// POST: /api/auth/accept-terms
    /// </summary>
    [Authorize]
    [HttpPost("accept-terms")]
    public async Task<IActionResult> AcceptTerms()
    {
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

        user.HasAcceptedTerms = true;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Đã đồng ý điều khoản dịch vụ.",
            hasAcceptedTerms = user.HasAcceptedTerms,
            user = new UserProfileResponse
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
                CreatedAt = user.CreatedAt
            }
        });
    }

    /// <summary>
    /// Cập nhật thông tin khảo sát người dùng mới.
    /// POST: /api/auth/survey-info
    /// </summary>
    [Authorize]
    [HttpPost("survey-info")]
    public async Task<IActionResult> UpdateSurveyInfo([FromBody] SurveyInfoRequest request)
    {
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

        if (!string.IsNullOrWhiteSpace(request.FullName))
        {
            user.FullName = request.FullName.Trim();
        }

        if (!string.IsNullOrWhiteSpace(request.PreferredLanguage))
        {
            user.PreferredLanguage = request.PreferredLanguage.Trim();
        }

        if (!string.IsNullOrWhiteSpace(request.ReferralSource))
        {
            user.ReferralSource = request.ReferralSource.Trim();
        }

        user.SurveyCompleted = true;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Đã lưu thông tin khảo sát.",
            surveyCompleted = user.SurveyCompleted,
            user = new UserProfileResponse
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
                CreatedAt = user.CreatedAt
            }
        });
    }

    /// <summary>
    /// Cập nhật nhu cầu sử dụng (Bước 3 Onboarding).
    /// POST: /api/auth/survey-usecase
    /// </summary>
    [Authorize]
    [HttpPost("survey-usecase")]
    public async Task<IActionResult> UpdateSurveyUseCase([FromBody] SurveyUseCaseRequest request)
    {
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

        user.UseCase = request.UseCase?.Trim();
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Đã lưu nhu cầu sử dụng.",
            useCase = user.UseCase,
            user = new UserProfileResponse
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
                CreatedAt = user.CreatedAt
            }
        });
    }

    /// <summary>
    /// Cập nhật mục đích sử dụng và hoàn tất Onboarding (Bước 4 Onboarding).
    /// POST: /api/auth/survey-purposes
    /// </summary>
    [Authorize]
    [HttpPost("survey-purposes")]
    public async Task<IActionResult> UpdateSurveyPurposes([FromBody] SurveyPurposesRequest request)
    {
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

        if (request.Purposes != null && request.Purposes.Count > 0)
        {
            user.Purposes = System.Text.Json.JsonSerializer.Serialize(request.Purposes);
        }

        user.OnboardingCompleted = true;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Đã hoàn thành Onboarding thành công.",
            onboardingCompleted = user.OnboardingCompleted,
            purposes = user.Purposes,
            user = UserProfileResponse.FromUser(user)
        });
    }

    /// <summary>
    /// Đổi mật khẩu tài khoản hiện tại.
    /// PUT: /api/auth/change-password
    /// </summary>
    [Authorize]
    [HttpPut("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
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

        if (string.IsNullOrWhiteSpace(user.PasswordHash))
        {
            return BadRequest(new { message = "Tài khoản đăng nhập qua Google hiện chưa sử dụng mật khẩu cục bộ." });
        }

        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new { message = "Mật khẩu hiện tại không chính xác." });
        }

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Người dùng {UserId} đã cập nhật mật khẩu thành công", user.Id);
        return Ok(new { success = true, message = "Cập nhật mật khẩu thành công." });
    }

    /// <summary>
    /// Yêu cầu đặt lại mật khẩu qua email (Rate limit: 3 lần / 15 phút mỗi email và mỗi IP).
    /// POST: /api/auth/forgot-password
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

        if (IsForgotPasswordRateLimited($"forgot_pw:ip:{clientIp}") ||
            IsForgotPasswordRateLimited($"forgot_pw:email:{normalizedEmail}"))
        {
            return StatusCode(429, new
            {
                code = "RATE_LIMITED",
                message = "Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 15 phút."
            });
        }

        await _authService.RequestPasswordResetAsync(normalizedEmail, request.Locale, HttpContext.RequestAborted);

        return Ok(new
        {
            success = true,
            message = "Nếu email tồn tại trong hệ thống, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu."
        });
    }

    /// <summary>
    /// Kiểm tra link đặt lại mật khẩu còn hợp lệ không trước khi hiển thị form.
    /// GET: /api/auth/verify-reset-token?token=...&email=...
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpGet("verify-reset-token")]
    public async Task<IActionResult> VerifyResetToken([FromQuery] string? token, [FromQuery] string? email)
    {
        if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(email))
        {
            return BadRequest(new
            {
                valid = false,
                message = "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."
            });
        }

        var valid = await _authService.VerifyPasswordResetTokenAsync(email, token, HttpContext.RequestAborted);
        if (!valid)
        {
            return BadRequest(new
            {
                valid = false,
                message = "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."
            });
        }

        return Ok(new { valid = true });
    }

    /// <summary>
    /// Đặt lại mật khẩu mới bằng token hợp lệ.
    /// POST: /api/auth/reset-password
    /// </summary>
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var (success, message) = await _authService.ResetPasswordAsync(
            request.Email,
            request.Token,
            request.NewPassword,
            HttpContext.RequestAborted);

        if (!success)
        {
            return BadRequest(new { message });
        }

        return Ok(new { success = true, message });
    }

    private bool IsForgotPasswordRateLimited(string cacheKey)
    {
        var now = DateTime.UtcNow;
        lock (RateLimitLock)
        {
            var timestamps = _cache.Get<List<DateTime>>(cacheKey) ?? [];
            timestamps = timestamps.Where(ts => now - ts < ForgotPasswordWindow).ToList();
            if (timestamps.Count >= ForgotPasswordMaxRequests)
            {
                _cache.Set(cacheKey, timestamps, ForgotPasswordWindow);
                return true;
            }

            timestamps.Add(now);
            _cache.Set(cacheKey, timestamps, ForgotPasswordWindow);
            return false;
        }
    }
}
