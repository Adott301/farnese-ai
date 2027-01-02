using System.ComponentModel;
using System.Text.Json;
using Microsoft.SemanticKernel;

namespace VibeScript.Api.Services;

public class ProjectManagerPlugin
{
    private readonly ITaskService _taskService;
    private readonly Guid _userId;

    public bool TasksUpdated { get; private set; }

    public ProjectManagerPlugin(ITaskService taskService, Guid userId)
    {
        _taskService = taskService;
        _userId = userId;
    }

    [KernelFunction("GetActiveTasks")]
    [Description("Lấy danh sách các công việc (tasks) hiện tại của người dùng, gồm id, title, status (Todo/InProgress/Done), và dueDate.")]
    public async Task<string> GetActiveTasksAsync()
    {
        var tasks = await _taskService.GetTasksAsync(_userId);
        if (tasks.Count == 0)
        {
            return "Hiện chưa có công việc nào trong danh sách.";
        }

        return JsonSerializer.Serialize(tasks.Select(t => new
        {
            id = t.Id.ToString(),
            title = t.Title,
            status = t.Status,
            dueDate = t.DueDate?.ToString("yyyy-MM-dd")
        }));
    }

    [KernelFunction("CreateNewTask")]
    [Description("Tạo một công việc (task) mới cho người dùng. Tham số dueDate có thể bỏ trống hoặc truyền dạng yyyy-MM-dd.")]
    public async Task<string> CreateNewTaskAsync(
        [Description("Tiêu đề công việc cần làm")] string title,
        [Description("Ngày hết hạn định dạng yyyy-MM-dd, hoặc chuỗi rỗng nếu không có")] string? dueDate = null)
    {
        if (string.IsNullOrWhiteSpace(title))
        {
            return "Không thể tạo task vì tiêu đề đang trống.";
        }

        DateTime? parsedDue = null;
        if (!string.IsNullOrWhiteSpace(dueDate) && DateTime.TryParse(dueDate.Trim(), out var dt))
        {
            parsedDue = dt;
        }

        var created = await _taskService.CreateTaskAsync(_userId, title, parsedDue);
        TasksUpdated = true;
        return JsonSerializer.Serialize(new
        {
            created = true,
            id = created.Id.ToString(),
            title = created.Title,
            status = created.Status,
            dueDate = created.DueDate?.ToString("yyyy-MM-dd")
        });
    }

    [KernelFunction("MarkTaskAsDone")]
    [Description("Đánh dấu một công việc là đã hoàn thành (Done) theo taskId (GUID) hoặc khớp theo tên công việc nếu chỉ biết tên.")]
    public async Task<string> MarkTaskAsDoneAsync(
        [Description("ID dạng GUID của task hoặc từ khóa tên task cần đánh dấu Done")] string taskId)
    {
        return await UpdateTaskStatusInternalAsync(taskId, "Done");
    }

    [KernelFunction("UpdateTaskStatus")]
    [Description("Cập nhật trạng thái công việc sang Todo, InProgress hoặc Done theo taskId (GUID) hoặc tên công việc.")]
    public async Task<string> UpdateTaskStatusAsync(
        [Description("ID dạng GUID của task hoặc từ khóa tên task")] string taskId,
        [Description("Trạng thái mới: Todo, InProgress hoặc Done")] string status)
    {
        return await UpdateTaskStatusInternalAsync(taskId, status);
    }

    private async Task<string> UpdateTaskStatusInternalAsync(string taskIdOrTitle, string status)
    {
        if (string.IsNullOrWhiteSpace(taskIdOrTitle))
        {
            return "Thiếu taskId hoặc tên công việc để cập nhật.";
        }

        Guid? targetId = Guid.TryParse(taskIdOrTitle.Trim(), out var g) ? g : null;
        if (!targetId.HasValue)
        {
            var tasks = await _taskService.GetTasksAsync(_userId);
            var matched = tasks.FirstOrDefault(t =>
                t.Title.Contains(taskIdOrTitle.Trim(), StringComparison.OrdinalIgnoreCase));
            targetId = matched?.Id;
        }

        if (!targetId.HasValue)
        {
            return $"Không tìm thấy công việc phù hợp với '{taskIdOrTitle}'.";
        }

        var updated = await _taskService.UpdateTaskStatusAsync(_userId, targetId.Value, status);
        if (updated == null)
        {
            return $"Không tìm thấy công việc với ID {targetId.Value}.";
        }

        TasksUpdated = true;
        return JsonSerializer.Serialize(new
        {
            updated = true,
            id = updated.Id.ToString(),
            title = updated.Title,
            status = updated.Status
        });
    }
}
