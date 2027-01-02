using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public class AuthService : IAuthService
{
    private static readonly HashSet<string> SupportedLocales = new(StringComparer.OrdinalIgnoreCase)
    {
        "vi", "en", "zh", "ja", "ko", "fr", "de", "es", "pt", "ru"
    };

    private readonly AppDbContext _context;
    private readonly IConfiguration _configuration;
    private readonly IEmailSender _emailSender;
    private readonly ILogger<AuthService> _logger;

    public AuthService(
        AppDbContext context,
        IConfiguration configuration,
        IEmailSender emailSender,
        ILogger<AuthService> logger)
    {
        _context = context;
        _configuration = configuration;
        _emailSender = emailSender;
        _logger = logger;
    }

    public async Task<AuthResponse> RegisterAsync(RegisterRequest request)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        // 1. Kiểm tra email đã tồn tại hay chưa
        var emailExists = await _context.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail);
        if (emailExists)
        {
            throw new InvalidOperationException("Email này đã được đăng ký tài khoản.");
        }

        // 2. Mã hóa mật khẩu bằng BCrypt
        var passwordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);

        // 3. Tạo User mới với Role mặc định là "Free"
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalizedEmail,
            PasswordHash = passwordHash,
            FullName = request.FullName.Trim(),
            Role = "Free",
            CreatedAt = DateTime.UtcNow
        };

        // 4. Lưu vào cơ sở dữ liệu
        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        // 5. Tạo JWT Token và trả về thông tin
        var token = GenerateJwtToken(user);

        return new AuthResponse
        {
            Token = token,
            UserId = user.Id,
            Email = user.Email,
            FullName = user.FullName,
            Role = user.Role,
            IsLocked = user.IsLocked,
            Credits = user.Credits,
            HasAcceptedTerms = user.HasAcceptedTerms,
            PreferredLanguage = user.PreferredLanguage,
            ReferralSource = user.ReferralSource,
            SurveyCompleted = user.SurveyCompleted,
            OnboardingCompleted = user.OnboardingCompleted,
            AvatarUrl = user.AvatarUrl,
            Bio = user.Bio,
            DefaultVoiceId = user.DefaultVoiceId,
            DefaultMood = user.DefaultMood
        };
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        // 1. Tìm User theo Email
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);
        if (user == null)
        {
            throw new UnauthorizedAccessException("Email hoặc mật khẩu không chính xác.");
        }

        // 2. Chặn đăng nhập nếu tài khoản bị khóa
        if (user.IsLocked)
        {
            throw new UnauthorizedAccessException("Tài khoản đã bị khóa. Vui lòng liên hệ Admin.");
        }

        // 3. Xác thực mật khẩu
        if (string.IsNullOrWhiteSpace(user.PasswordHash))
        {
            throw new UnauthorizedAccessException("Tài khoản này được đăng ký qua Google. Vui lòng chọn Đăng nhập bằng Google.");
        }

        var isPasswordValid = BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash);
        if (!isPasswordValid)
        {
            throw new UnauthorizedAccessException("Email hoặc mật khẩu không chính xác.");
        }

        // 4. Kiểm tra và giới hạn số lần đăng nhập trong ngày (tối đa 5 lần/ngày)
        var todayUtc = DateTime.UtcNow.Date;
        if (user.LastLoginDate == null || user.LastLoginDate.Value.Date != todayUtc)
        {
            user.DailyLoginCount = 0;
            user.LastLoginDate = todayUtc;
        }

        if (user.Role != "Admin" && user.DailyLoginCount >= 30)
        {
            throw new InvalidOperationException("Bạn đã đăng nhập quá nhiều lần trong ngày. Vui lòng thử lại sau 24 giờ.");
        }

        user.DailyLoginCount++;
        user.LastLoginDate = todayUtc;
        await _context.SaveChangesAsync();

        // 4. Sinh JWT Token
        var token = GenerateJwtToken(user);

        return new AuthResponse
        {
            Token = token,
            UserId = user.Id,
            Email = user.Email,
            FullName = user.FullName,
            Role = user.Role,
            IsLocked = user.IsLocked,
            Credits = user.Credits,
            HasAcceptedTerms = user.HasAcceptedTerms,
            PreferredLanguage = user.PreferredLanguage,
            ReferralSource = user.ReferralSource,
            SurveyCompleted = user.SurveyCompleted,
            OnboardingCompleted = user.OnboardingCompleted,
            AvatarUrl = user.AvatarUrl,
            Bio = user.Bio,
            DefaultVoiceId = user.DefaultVoiceId,
            DefaultMood = user.DefaultMood
        };
    }

    public async Task<AuthResponse> GoogleLoginAsync(GoogleLoginRequest request)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var googleId = request.GoogleId.Trim();

        // 1. Tìm user theo GoogleId hoặc Email
        var user = await _context.Users.FirstOrDefaultAsync(u =>
            u.GoogleId == googleId || u.Email.ToLower() == normalizedEmail);

        if (user == null)
        {
            // 2. Nếu chưa có: Tạo user mới với Role "Free", PasswordHash để trống
            user = new User
            {
                Id = Guid.NewGuid(),
                Email = normalizedEmail,
                FullName = string.IsNullOrWhiteSpace(request.FullName) ? normalizedEmail.Split('@')[0] : request.FullName.Trim(),
                GoogleId = googleId,
                PasswordHash = string.Empty,
                Role = "Free",
                IsLocked = false,
                CreatedAt = DateTime.UtcNow
            };
            _context.Users.Add(user);
        }
        else
        {
            // Chặn đăng nhập nếu tài khoản bị khóa
            if (user.IsLocked)
            {
                throw new UnauthorizedAccessException("Tài khoản đã bị khóa. Vui lòng liên hệ Admin.");
            }

            // 3. Nếu đã có: Cập nhật GoogleId nếu chưa có và đồng bộ FullName
            if (string.IsNullOrEmpty(user.GoogleId))
            {
                user.GoogleId = googleId;
            }

            if (string.IsNullOrWhiteSpace(user.FullName) && !string.IsNullOrWhiteSpace(request.FullName))
            {
                user.FullName = request.FullName.Trim();
            }
        }

        // 3. Kiểm tra và giới hạn số lần đăng nhập trong ngày (tối đa 5 lần/ngày)
        var todayUtc = DateTime.UtcNow.Date;
        if (user.LastLoginDate == null || user.LastLoginDate.Value.Date != todayUtc)
        {
            user.DailyLoginCount = 0;
            user.LastLoginDate = todayUtc;
        }

        if (user.Role != "Admin" && user.DailyLoginCount >= 30)
        {
            throw new InvalidOperationException("Bạn đã đăng nhập quá nhiều lần trong ngày. Vui lòng thử lại sau 24 giờ.");
        }

        user.DailyLoginCount++;
        user.LastLoginDate = todayUtc;

        await _context.SaveChangesAsync();

        // 4. Sinh JWT Token và trả về
        var token = GenerateJwtToken(user);

        return new AuthResponse
        {
            Token = token,
            UserId = user.Id,
            Email = user.Email,
            FullName = user.FullName,
            Role = user.Role,
            IsLocked = user.IsLocked,
            Credits = user.Credits,
            HasAcceptedTerms = user.HasAcceptedTerms,
            PreferredLanguage = user.PreferredLanguage,
            ReferralSource = user.ReferralSource,
            SurveyCompleted = user.SurveyCompleted,
            OnboardingCompleted = user.OnboardingCompleted,
            AvatarUrl = user.AvatarUrl,
            Bio = user.Bio,
            DefaultVoiceId = user.DefaultVoiceId,
            DefaultMood = user.DefaultMood
        };
    }

    private string GenerateJwtToken(User user)
    {
        var secretKey = _configuration["Jwt:SecretKey"];
        if (string.IsNullOrWhiteSpace(secretKey))
        {
            throw new InvalidOperationException("JWT Secret Key is missing in environment variables or configuration.");
        }
        var issuer = _configuration["Jwt:Issuer"] ?? "VibeScript";
        var audience = _configuration["Jwt:Audience"] ?? "VibeScriptClient";
        var expiryMinutesStr = _configuration["Jwt:ExpiryMinutes"];
        var expiryMinutes = int.TryParse(expiryMinutesStr, out var exp) ? exp : 43200; // 30 ngày (30 * 24 * 60)

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Role, user.Role),
            new("role", user.Role),
            new("name", user.FullName),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var tokenDescriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Expires = DateTime.UtcNow.AddMinutes(expiryMinutes),
            Issuer = issuer,
            Audience = audience,
            SigningCredentials = creds
        };

        var tokenHandler = new JwtSecurityTokenHandler();
        var token = tokenHandler.CreateToken(tokenDescriptor);
        return tokenHandler.WriteToken(token);
    }

    public async Task RequestPasswordResetAsync(
        string email,
        string? locale = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(email)) return;

        var normalizedEmail = email.Trim().ToLowerInvariant();
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail, cancellationToken);

        // Không tiết lộ email có tồn tại hay không
        if (user == null || user.IsLocked)
        {
            return;
        }

        var now = DateTime.UtcNow;
        var activeTokens = await _context.PasswordResetTokens
            .Where(t => t.UserId == user.Id && !t.IsUsed)
            .ToListAsync(cancellationToken);

        foreach (var existing in activeTokens)
        {
            existing.IsUsed = true;
            existing.UsedAt = now;
        }

        var rawToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        var tokenHash = ComputeSha256Hex(rawToken);

        var resetEntity = new PasswordResetToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = tokenHash,
            ExpiresAt = now.AddMinutes(30),
            IsUsed = false,
            CreatedAt = now,
        };
        _context.PasswordResetTokens.Add(resetEntity);
        await _context.SaveChangesAsync(cancellationToken);

        var resolvedLocale = !string.IsNullOrWhiteSpace(locale) && SupportedLocales.Contains(locale.Trim())
            ? locale.Trim().ToLowerInvariant()
            : (!string.IsNullOrWhiteSpace(user.PreferredLanguage) && SupportedLocales.Contains(user.PreferredLanguage.Trim())
                ? user.PreferredLanguage.Trim().ToLowerInvariant()
                : "vi");

        var frontendUrl = (_configuration["AppSettings:FrontendUrl"] ?? "http://localhost:3000").TrimEnd('/');
        var encodedToken = Uri.EscapeDataString(rawToken);
        var encodedEmail = Uri.EscapeDataString(user.Email);
        var resetUrl = $"{frontendUrl}/{resolvedLocale}/reset-password?token={encodedToken}&email={encodedEmail}";

        var isVi = resolvedLocale == "vi";
        var subject = isVi
            ? "Đặt lại mật khẩu tài khoản Farnese AI"
            : "Reset your Farnese AI password";

        var htmlBody = BuildResetEmailHtml(user.FullName, resetUrl, isVi);

        try
        {
            await _emailSender.SendEmailAsync(user.Email, subject, htmlBody, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Không thể gửi email đặt lại mật khẩu cho người dùng {UserId}", user.Id);
        }
    }

    public async Task<bool> VerifyPasswordResetTokenAsync(
        string email,
        string token,
        CancellationToken cancellationToken = default)
    {
        var match = await FindValidResetTokenAsync(email, token, cancellationToken);
        return match != null;
    }

    public async Task<(bool Success, string Message)> ResetPasswordAsync(
        string email,
        string token,
        string newPassword,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(newPassword) ||
            newPassword.Length < 8 ||
            !newPassword.Any(char.IsLetter) ||
            !newPassword.Any(char.IsDigit))
        {
            return (false, "Mật khẩu mới phải có ít nhất 8 ký tự, bao gồm cả chữ và số.");
        }

        var tokenRecord = await FindValidResetTokenAsync(email, token, cancellationToken);
        if (tokenRecord?.User == null)
        {
            return (false, "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.");
        }

        var now = DateTime.UtcNow;
        tokenRecord.User.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);

        var allUnused = await _context.PasswordResetTokens
            .Where(t => t.UserId == tokenRecord.UserId && !t.IsUsed)
            .ToListAsync(cancellationToken);

        foreach (var item in allUnused)
        {
            item.IsUsed = true;
            item.UsedAt = now;
        }

        await _context.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Người dùng {UserId} đã đặt lại mật khẩu qua email thành công", tokenRecord.UserId);
        return (true, "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.");
    }

    private async Task<PasswordResetToken?> FindValidResetTokenAsync(
        string email,
        string token,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(token))
        {
            return null;
        }

        var normalizedEmail = email.Trim().ToLowerInvariant();
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail, cancellationToken);
        if (user == null || user.IsLocked)
        {
            return null;
        }

        var unescapedToken = token.Contains('%') ? Uri.UnescapeDataString(token) : token;
        var hashPrimary = ComputeSha256Hex(unescapedToken);
        var hashRaw = ComputeSha256Hex(token);
        var now = DateTime.UtcNow;

        return await _context.PasswordResetTokens
            .Include(t => t.User)
            .Where(t =>
                t.UserId == user.Id &&
                !t.IsUsed &&
                t.ExpiresAt > now &&
                (t.TokenHash == hashPrimary || t.TokenHash == hashRaw))
            .OrderByDescending(t => t.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
    }

    private static string ComputeSha256Hex(string raw)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(bytes);
    }

    private static string BuildResetEmailHtml(string? fullName, string resetUrl, bool isVi)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? (isVi ? "bạn" : "there") : fullName);
        var safeUrl = WebUtility.HtmlEncode(resetUrl);

        if (isVi)
        {
            return $"""
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #18181b; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px;">
              <h2 style="margin: 0 0 12px; font-size: 20px; color: #18181b;">Đặt lại mật khẩu Farnese AI</h2>
              <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">Xin chào {safeName},</p>
              <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Nhấn vào nút bên dưới để tạo mật khẩu mới (liên kết có hiệu lực trong 30 phút):</p>
              <p style="margin: 0 0 24px;">
                <a href="{safeUrl}" style="display: inline-block; padding: 12px 24px; background-color: #db2777; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 8px;">Đặt lại mật khẩu</a>
              </p>
              <p style="margin: 0 0 8px; font-size: 12px; color: #71717a;">Nếu nút trên không hoạt động, bạn có thể sao chép liên kết sau vào trình duyệt:</p>
              <p style="margin: 0 0 16px; font-size: 12px; word-break: break-all; color: #52525b;">{safeUrl}</p>
              <p style="margin: 0; font-size: 12px; color: #71717a;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.</p>
            </div>
            """;
        }

        return $"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #18181b; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #18181b;">Reset your Farnese AI password</h2>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">Hi {safeName},</p>
          <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3f3f46;">We received a request to reset your account password. Click the button below to choose a new password (this link expires in 30 minutes):</p>
          <p style="margin: 0 0 24px;">
            <a href="{safeUrl}" style="display: inline-block; padding: 12px 24px; background-color: #db2777; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 8px;">Reset password</a>
          </p>
          <p style="margin: 0 0 8px; font-size: 12px; color: #71717a;">If the button doesn't work, copy and paste this link into your browser:</p>
          <p style="margin: 0 0 16px; font-size: 12px; word-break: break-all; color: #52525b;">{safeUrl}</p>
          <p style="margin: 0; font-size: 12px; color: #71717a;">If you didn't request this, you can safely ignore this email.</p>
        </div>
        """;
    }
}

