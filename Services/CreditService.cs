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

    public async Task<int> DeductCreditsAsync(Guid userId, int amount, string? requestId = null)
    {
        if (amount <= 0) return await GetCreditsAsync(userId);

        await using var tx = await _context.Database.BeginTransactionAsync();

        string? deductKey = !string.IsNullOrWhiteSpace(requestId)
            ? $"CREDIT_DEDUCT:{requestId.Trim()}"
            : null;

        if (deductKey != null)
        {
            // Khóa hàng User trong transaction để tránh race giữa 2 request cùng requestId
            int locked = await _context.Users
                .Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.Credits, u => u.Credits));

            if (locked == 0)
            {
                throw new UnauthorizedAccessException("Không tìm thấy tài khoản người dùng.");
            }

            bool alreadyDeducted = await _context.UserActivities
                .AsNoTracking()
                .AnyAsync(a => a.UserId == userId && a.ActionType == deductKey);
            if (alreadyDeducted)
            {
                await tx.CommitAsync();
                return await GetCreditsAsync(userId);
            }
        }

        int affected = await _context.Users
            .Where(u => u.Id == userId && u.Credits >= amount)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Credits, u => u.Credits - amount));

        if (affected == 0)
        {
            bool exists = await _context.Users.AsNoTracking().AnyAsync(u => u.Id == userId);
            if (!exists)
            {
                throw new UnauthorizedAccessException("Không tìm thấy tài khoản người dùng.");
            }
            throw new InvalidOperationException("Bạn đã hết lượt sử dụng. Vui lòng nâng cấp tài khoản.");
        }

        if (deductKey != null)
        {
            _context.UserActivities.Add(new Models.UserActivity
            {
                UserId = userId,
                ActionType = deductKey,
                Details = $"amount={amount}"
            });
            await _context.SaveChangesAsync();
        }

        await tx.CommitAsync();

        int remaining = await GetCreditsAsync(userId);
        _logger.LogInformation("Đã trừ {Amount} credits của User {UserId} (requestId={RequestId}). Còn lại: {Remaining}", amount, userId, requestId ?? "-", remaining);
        return remaining;
    }

    public async Task<bool> RefundCreditsAsync(Guid userId, int amount, string? requestId = null)
    {
        if (amount <= 0 || string.IsNullOrWhiteSpace(requestId))
        {
            _logger.LogWarning("Từ chối hoàn {Amount} credits cho User {UserId} do thiếu requestId hoặc amount <= 0.", amount, userId);
            return false;
        }

        try
        {
            await using var tx = await _context.Database.BeginTransactionAsync();

            var trimmedReqId = requestId.Trim();
            var deductKey = $"CREDIT_DEDUCT:{trimmedReqId}";
            var refundKey = $"CREDIT_REFUND:{trimmedReqId}";

            int locked = await _context.Users
                .Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.Credits, u => u.Credits));

            if (locked == 0)
            {
                return false;
            }

            // 1c: Chỉ hoàn khi tồn tại bản ghi trừ khớp requestId và chưa từng hoàn
            bool hasDeductRecord = await _context.UserActivities
                .AsNoTracking()
                .AnyAsync(a => a.UserId == userId && a.ActionType == deductKey);
            if (!hasDeductRecord)
            {
                _logger.LogWarning("Từ chối hoàn {Amount} credits cho User {UserId}: không tồn tại bản ghi trừ khớp requestId={RequestId}.", amount, userId, trimmedReqId);
                return false;
            }

            bool alreadyRefunded = await _context.UserActivities
                .AsNoTracking()
                .AnyAsync(a => a.UserId == userId && a.ActionType == refundKey);
            if (alreadyRefunded)
            {
                await tx.CommitAsync();
                return false;
            }

            int affected = await _context.Users
                .Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.Credits, u => u.Credits + amount));

            if (affected == 0)
            {
                return false;
            }

            _context.UserActivities.Add(new Models.UserActivity
            {
                UserId = userId,
                ActionType = refundKey,
                Details = $"amount={amount}"
            });
            await _context.SaveChangesAsync();

            await tx.CommitAsync();

            int currentCredits = await GetCreditsAsync(userId);
            _logger.LogInformation("Đã hoàn lại {Amount} credits cho User {UserId} (requestId={RequestId}). Số dư hiện tại: {Credits}", amount, userId, trimmedReqId, currentCredits);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi hoàn {Amount} credits cho User {UserId} (requestId={RequestId})", amount, userId, requestId);
            return false;
        }
    }
}
