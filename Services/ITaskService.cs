using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public interface ITaskService
{
    Task<List<ProjectTask>> GetTasksAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<ProjectTask> CreateTaskAsync(Guid userId, string title, DateTime? dueDate = null, CancellationToken cancellationToken = default);
    Task<ProjectTask?> UpdateTaskStatusAsync(Guid userId, Guid taskId, string status, CancellationToken cancellationToken = default);
    Task<bool> DeleteTaskAsync(Guid userId, Guid taskId, CancellationToken cancellationToken = default);
}
