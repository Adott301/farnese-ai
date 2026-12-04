using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;

namespace VibeScript.Api.Services;

public class CreditService : ICreditService
{
    private readonly AppDbContext _context;
    private readonly ILogger<CreditService> _logger;

    public CreditService(AppDbContext context, ILogger<CreditService> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<int> GetCreditsAsync(Guid userId)
    {
        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null)
        {
            throw new UnauthorizedAccessException("Không tìm thấy tài khoản người dùng.");
        }
        return user.Credits;
    }

    public async Task<int> DeductCreditsAsync(Guid userId, int amount)
    {
        if (amount <= 0) return await GetCreditsAsync(userId);

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null)
        {
            throw new UnauthorizedAccessException("Không tìm thấy tài khoản người dùng.");
        }

        if (user.Credits < amount)
        {
            throw new InvalidOperationException("Bạn đã hết lượt sử dụng. Vui lòng nâng cấp tài khoản.");
        }

        user.Credits -= amount;
        await _context.SaveChangesAsync();

        _logger.LogInformation("Đã trừ {Amount} credits của User {UserId}. Còn lại: {Remaining}", amount, userId, user.Credits);
        return user.Credits;
    }

    public async Task RefundCreditsAsync(Guid userId, int amount)
    {
        if (amount <= 0) return;

        try
        {
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId);
            if (user == null) return;

            user.Credits += amount;
            await _context.SaveChangesAsync();

            _logger.LogInformation("Đã hoàn lại {Amount} credits cho User {UserId}. Số dư hiện tại: {Credits}", amount, userId, user.Credits);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi hoàn {Amount} credits cho User {UserId}", amount, userId);
        }
    }
}
