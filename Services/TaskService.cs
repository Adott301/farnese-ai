using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

namespace VibeScript.Api.Services;

public class TaskService : ITaskService
{
    private readonly AppDbContext _context;

    public TaskService(AppDbContext context)
    {
        _context = context;
    }

    public static string NormalizeStatus(string? status)
    {
        var s = (status ?? string.Empty).Trim().ToLowerInvariant();
        return s switch
        {
            "inprogress" or "in_progress" or "in progress" or "doing" => "InProgress",
            "done" or "completed" or "complete" => "Done",
            _ => "Todo"
        };
    }

    public async Task<List<ProjectTask>> GetTasksAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await _context.ProjectTasks
            .AsNoTracking()
            .Where(t => t.UserId == userId)
            .OrderBy(t => t.Status == "Done" ? 1 : 0)
            .ThenByDescending(t => t.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<ProjectTask> CreateTaskAsync(
        Guid userId,
        string title,
        DateTime? dueDate = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedDue = dueDate.HasValue
            ? DateTime.SpecifyKind(dueDate.Value, DateTimeKind.Utc)
            : (DateTime?)null;

        var task = new ProjectTask
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = title.Trim(),
            Status = "Todo",
            CreatedAt = DateTime.UtcNow,
            DueDate = normalizedDue
        };

        _context.ProjectTasks.Add(task);
        await _context.SaveChangesAsync(cancellationToken);
        return task;
    }

    public async Task<ProjectTask?> UpdateTaskStatusAsync(
        Guid userId,
        Guid taskId,
        string status,
        CancellationToken cancellationToken = default)
    {
        var task = await _context.ProjectTasks
            .FirstOrDefaultAsync(t => t.Id == taskId && t.UserId == userId, cancellationToken);
        if (task == null)
        {
            return null;
        }

        task.Status = NormalizeStatus(status);
        await _context.SaveChangesAsync(cancellationToken);
        return task;
    }

    public async Task<bool> DeleteTaskAsync(Guid userId, Guid taskId, CancellationToken cancellationToken = default)
    {
        var task = await _context.ProjectTasks
            .FirstOrDefaultAsync(t => t.Id == taskId && t.UserId == userId, cancellationToken);
        if (task == null)
        {
            return false;
        }

        _context.ProjectTasks.Remove(task);
        await _context.SaveChangesAsync(cancellationToken);
        return true;
    }
}
