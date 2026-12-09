using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public class ChatService : IChatService
{
    private const string PromptFileName = "ChatAgent.system.txt";
    private readonly Kernel _kernel;
    private readonly IPromptService _promptService;
    private readonly ITaskService _taskService;
    private readonly ILogger<ChatService> _logger;

    public ChatService(
        Kernel kernel,
        IPromptService promptService,
        ITaskService taskService,
        ILogger<ChatService> logger)
    {
        _kernel = kernel;
        _promptService = promptService;
        _taskService = taskService;
        _logger = logger;
    }

    public async Task<ChatAskResult> AskAsync(
        string message,
        Guid? userId = null,
        string? preferences = null,
        CancellationToken cancellationToken = default)
    {
        var systemPrompt = await _promptService.GetPromptAsync(PromptFileName, cancellationToken);
        var reqKernel = _kernel.Clone();
        ProjectManagerPlugin? pmPlugin = null;

        if (userId.HasValue)
        {
            pmPlugin = new ProjectManagerPlugin(_taskService, userId.Value);
            reqKernel.Plugins.AddFromObject(pmPlugin, "ProjectManager");
        }

        var chatService = reqKernel.GetRequiredService<IChatCompletionService>();
        var chatHistory = new ChatHistory();
        chatHistory.AddSystemMessage(systemPrompt);
        if (!string.IsNullOrWhiteSpace(preferences))
        {
            chatHistory.AddSystemMessage($"Thông tin xưng hô và phong cách người dùng đã chọn: {preferences.Trim()}");
        }
        if (!userId.HasValue)
        {
            chatHistory.AddSystemMessage("Lưu ý: Người dùng hiện chưa đăng nhập. Nếu họ hỏi về công việc cá nhân, hãy nhắc họ đăng nhập để xem và cập nhật TaskBoard.");
        }
        chatHistory.AddUserMessage(message);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            Temperature = 0.6,
            MaxTokens = 1024,
            ToolCallBehavior = userId.HasValue
                ? GeminiToolCallBehavior.AutoInvokeKernelFunctions
                : null
        };

        var result = await chatService.GetChatMessageContentAsync(
            chatHistory,
            executionSettings,
            reqKernel,
            cancellationToken);

        var reply = result.Content?.Trim();
        if (string.IsNullOrWhiteSpace(reply))
        {
            _logger.LogWarning("ChatAgent trả về nội dung rỗng từ Gemini.");
            reply = "Mình chưa nhận được phản hồi rõ ràng, bạn thử hỏi lại cụ thể hơn nhé!";
        }

        return new ChatAskResult(reply, pmPlugin?.TasksUpdated ?? false);
    }
}
