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
        var systemParts = new List<string> { systemPrompt };
        if (!string.IsNullOrWhiteSpace(preferences))
        {
            systemParts.Add($"Thông tin xưng hô và phong cách người dùng đã chọn: {preferences.Trim()}");
        }
        if (!userId.HasValue)
        {
            systemParts.Add("Lưu ý: Người dùng hiện chưa đăng nhập. Nếu họ hỏi về công việc cá nhân, hãy nhắc họ đăng nhập để xem và cập nhật TaskBoard.");
        }
        chatHistory.AddSystemMessage(string.Join("\n\n", systemParts));
        chatHistory.AddUserMessage(message);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            Temperature = 0.6,
            MaxTokens = 1024,
            ToolCallBehavior = userId.HasValue
                ? GeminiToolCallBehavior.EnableKernelFunctions
                : null
        };

        ChatMessageContent? result = null;
        const int maxToolIterations = 5;

        for (var iteration = 0; iteration < maxToolIterations; iteration++)
        {
            result = await chatService.GetChatMessageContentAsync(
                chatHistory,
                executionSettings,
                reqKernel,
                cancellationToken);

            chatHistory.Add(result);

            var functionCalls = FunctionCallContent.GetFunctionCalls(result).ToList();
            if (functionCalls.Count == 0)
            {
                break;
            }

            foreach (var functionCall in functionCalls)
            {
                try
                {
                    var fnResult = await functionCall.InvokeAsync(reqKernel, cancellationToken);
                    var rawResult = fnResult.ToString() ?? "OK";
                    chatHistory.Add(new ChatMessageContent(
                        AuthorRole.Tool,
                        new ChatMessageContentItemCollection
                        {
                            new FunctionResultContent(
                                functionCall.FunctionName,
                                functionCall.PluginName,
                                functionCall.Id,
                                rawResult)
                        }));
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(
                        ex,
                        "Lỗi khi thực thi tool {Plugin}.{Function}",
                        functionCall.PluginName,
                        functionCall.FunctionName);
                    chatHistory.Add(new ChatMessageContent(
                        AuthorRole.Tool,
                        new ChatMessageContentItemCollection
                        {
                            new FunctionResultContent(
                                functionCall.FunctionName,
                                functionCall.PluginName,
                                functionCall.Id,
                                $"Lỗi thực thi tool: {ex.Message}")
                        }));
                }
            }
        }

        var reply = result?.Content?.Trim();
        if (string.IsNullOrWhiteSpace(reply))
        {
            _logger.LogWarning("ChatAgent trả về nội dung rỗng từ Gemini.");
            reply = "Mình chưa nhận được phản hồi rõ ràng, bạn thử hỏi lại cụ thể hơn nhé!";
        }

        return new ChatAskResult(reply, pmPlugin?.TasksUpdated ?? false);
    }
}
