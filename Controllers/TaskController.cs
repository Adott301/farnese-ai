using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

public sealed class CreateTaskRequest
{
    [Required(ErrorMessage = "Vui lòng nhập tiêu đề công việc.")]
    [MaxLength(256)]
    public string Title { get; set; } = string.Empty;

    public DateTime? DueDate { get; set; }
}

public sealed class UpdateTaskStatusRequest
{
    [Required]
    [MaxLength(32)]
    public string Status { get; set; } = "Todo";
}

[ApiController]
[Route("api/tasks")]
[Authorize]
public class TaskController : ControllerBase
{
    private readonly ITaskService _taskService;

    public TaskController(ITaskService taskService)
    {
        _taskService = taskService;
    }

    [HttpGet]
    public async Task<IActionResult> GetTasks(CancellationToken cancellationToken)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var tasks = await _taskService.GetTasksAsync(userId.Value, cancellationToken);
        return Ok(tasks.Select(t => new
        {
            id = t.Id,
            userId = t.UserId,
            title = t.Title,
            status = t.Status,
            createdAt = t.CreatedAt,
            dueDate = t.DueDate
        }));
    }

    [HttpPost]
    public async Task<IActionResult> CreateTask([FromBody] CreateTaskRequest? request, CancellationToken cancellationToken)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        if (request == null || string.IsNullOrWhiteSpace(request.Title))
        {
            return BadRequest(new { message = "Tiêu đề công việc không được để trống." });
        }

        var created = await _taskService.CreateTaskAsync(userId.Value, request.Title, request.DueDate, cancellationToken);
        return Ok(new
        {
            id = created.Id,
            userId = created.UserId,
            title = created.Title,
            status = created.Status,
            createdAt = created.CreatedAt,
            dueDate = created.DueDate
        });
    }

    [HttpPatch("{id:guid}/status")]
    [HttpPut("{id:guid}/status")]
    public async Task<IActionResult> UpdateTaskStatus(Guid id, [FromBody] UpdateTaskStatusRequest? request, CancellationToken cancellationToken)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        if (request == null || string.IsNullOrWhiteSpace(request.Status))
        {
            return BadRequest(new { message = "Trạng thái không hợp lệ." });
        }

        var updated = await _taskService.UpdateTaskStatusAsync(userId.Value, id, request.Status, cancellationToken);
        if (updated == null)
        {
            return NotFound(new { message = "Không tìm thấy công việc." });
        }

        return Ok(new
        {
            id = updated.Id,
            userId = updated.UserId,
            title = updated.Title,
            status = updated.Status,
            createdAt = updated.CreatedAt,
            dueDate = updated.DueDate
        });
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteTask(Guid id, CancellationToken cancellationToken)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var deleted = await _taskService.DeleteTaskAsync(userId.Value, id, cancellationToken);
        if (!deleted)
        {
            return NotFound(new { message = "Không tìm thấy công việc." });
        }

        return Ok(new { deleted = true, id });
    }
}
