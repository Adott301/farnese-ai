namespace VibeScript.Api.Services;

public interface ICreditService
{
    Task<int> GetCreditsAsync(Guid userId);
    Task<int> DeductCreditsAsync(Guid userId, int amount, string? requestId = null);
    Task<bool> RefundCreditsAsync(Guid userId, int amount, string? requestId = null);
}
