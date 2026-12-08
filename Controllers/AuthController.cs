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
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly AppDbContext _context;
    private readonly ILogger<AuthController> _logger;

    public AuthController(IAuthService authService, AppDbContext context, ILogger<AuthController> logger)
    {
        _authService = authService;
        _context = context;
        _logger = logger;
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
    /// Đăng nhập hoặc tạo mới tài khoản qua Google OAuth.
    /// </summary>
    [HttpPost("google-login")]
    public async Task<IActionResult> GoogleLogin([FromBody] GoogleLoginRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        try
        {
            var result = await _authService.GoogleLoginAsync(request);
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
            _logger.LogError(ex, "Lỗi xảy ra trong quá trình đăng nhập Google: {Email}", request.Email);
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
}
