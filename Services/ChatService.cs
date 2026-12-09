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
    private readonly ILogger<ChatService> _logger;

    public ChatService(
        Kernel kernel,
        IPromptService promptService,
        ILogger<ChatService> logger)
    {
        _kernel = kernel;
        _promptService = promptService;
        _logger = logger;
    }

    public async Task<string> AskAsync(string message, CancellationToken cancellationToken = default)
    {
        var systemPrompt = await _promptService.GetPromptAsync(PromptFileName, cancellationToken);
        var chatService = _kernel.GetRequiredService<IChatCompletionService>();

        var chatHistory = new ChatHistory();
        chatHistory.AddSystemMessage(systemPrompt);
        chatHistory.AddUserMessage(message);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            Temperature = 0.6,
            MaxTokens = 1024,
        };

        var result = await chatService.GetChatMessageContentAsync(
            chatHistory,
            executionSettings,
            _kernel,
            cancellationToken);

        var reply = result.Content?.Trim();
        if (string.IsNullOrWhiteSpace(reply))
        {
            _logger.LogWarning("ChatAgent trả về nội dung rỗng từ Gemini.");
            return "Mình chưa nhận được phản hồi rõ ràng, bạn thử hỏi lại cụ thể hơn nhé!";
        }

        return reply;
    }
}
