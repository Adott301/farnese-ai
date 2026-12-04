using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface IAdminService
{
    Task<UserDetailAdminDto?> GetUserDetailAsync(Guid userId);
    Task<AdminStatsDto> GetStatsAsync();
    Task LogActivityAsync(Guid userId, string actionType, string details);
    Task<bool> SetLockStatusAsync(Guid userId, bool isLocked, Guid? currentAdminId = null);
}

