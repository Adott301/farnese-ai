using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public class AuthService : IAuthService
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuration;

    public AuthService(AppDbContext context, IConfiguration configuration)
    {
        _context = context;
        _configuration = configuration;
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
}

