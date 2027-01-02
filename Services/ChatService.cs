using System.Runtime.CompilerServices;
using System.Text;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;
using UglyToad.PdfPig;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public class ChatService : IChatService
{
    private const string PromptFileName = "ChatAgent.system.txt";
    private const int MaxAttachmentBytes = 10 * 1024 * 1024;
    private const int MaxAttachmentsPerMessage = 3;
    private const int MaxExtractedChars = 12000;
    private readonly Kernel _kernel;
    private readonly IPromptService _promptService;
    private readonly ITaskService _taskService;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<ChatService> _logger;

    public ChatService(
        Kernel kernel,
        IPromptService promptService,
        ITaskService taskService,
        IHttpClientFactory httpClientFactory,
        ILogger<ChatService> logger)
    {
        _kernel = kernel;
        _promptService = promptService;
        _taskService = taskService;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public async Task<ChatAskResult> AskAsync(
        string message,
        Guid? userId = null,
        string? preferences = null,
        IReadOnlyList<string>? attachmentUrls = null,
        CancellationToken cancellationToken = default,
        IReadOnlyList<ChatAttachmentInput>? attachments = null)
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

        var userItems = new ChatMessageContentItemCollection();
        var promptText = string.IsNullOrWhiteSpace(message)
            ? "Hãy phân tích và tóm tắt tệp đính kèm dưới đây."
            : message.Trim();
        userItems.Add(new TextContent(promptText));

        var resolvedAttachments = ResolveAttachmentInputs(attachments, attachmentUrls);
        if (resolvedAttachments.Count > 0)
        {
            await AppendAttachmentsAsync(userItems, resolvedAttachments, cancellationToken);
        }

        chatHistory.AddUserMessage(userItems);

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

    public async IAsyncEnumerable<ChatStreamChunk> AskStreamAsync(
        string message,
        Guid? userId = null,
        string? preferences = null,
        IReadOnlyList<string>? attachmentUrls = null,
        [EnumeratorCancellation] CancellationToken cancellationToken = default,
        IReadOnlyList<ChatAttachmentInput>? attachments = null)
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

        var userItems = new ChatMessageContentItemCollection();
        var promptText = string.IsNullOrWhiteSpace(message)
            ? "Hãy phân tích và tóm tắt tệp đính kèm dưới đây."
            : message.Trim();
        userItems.Add(new TextContent(promptText));

        var resolvedStreamAttachments = ResolveAttachmentInputs(attachments, attachmentUrls);
        if (resolvedStreamAttachments.Count > 0)
        {
            await AppendAttachmentsAsync(userItems, resolvedStreamAttachments, cancellationToken);
        }

        chatHistory.AddUserMessage(userItems);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            Temperature = 0.6,
            MaxTokens = 1024,
            ToolCallBehavior = userId.HasValue
                ? GeminiToolCallBehavior.EnableKernelFunctions
                : null
        };

        var fullReply = new StringBuilder();
        const int maxToolIterations = 5;
        var streamFallbackNeeded = false;

        for (var iteration = 0; iteration < maxToolIterations; iteration++)
        {
            var fcBuilder = new FunctionCallContentBuilder();
            var iterationText = new StringBuilder();
            var emittedAnyInIteration = false;

            await using var enumerator = chatService.GetStreamingChatMessageContentsAsync(
                chatHistory,
                executionSettings,
                reqKernel,
                cancellationToken).GetAsyncEnumerator(cancellationToken);

            while (true)
            {
                bool moved;
                StreamingChatMessageContent? chunk = null;
                try
                {
                    moved = await enumerator.MoveNextAsync();
                    if (moved)
                    {
                        chunk = enumerator.Current;
                    }
                }
                catch (Exception ex) when (iteration == 0 && fullReply.Length == 0 && ex is NotSupportedException)
                {
                    _logger.LogWarning(ex, "Streaming không được hỗ trợ, chuyển sang AskAsync fallback.");
                    streamFallbackNeeded = true;
                    break;
                }

                if (!moved) break;
                if (chunk == null) continue;

                fcBuilder.Append(chunk);

                if (!string.IsNullOrEmpty(chunk.Content))
                {
                    emittedAnyInIteration = true;
                    iterationText.Append(chunk.Content);
                    fullReply.Append(chunk.Content);
                    yield return new ChatStreamChunk("delta", chunk.Content);
                }
            }

            if (streamFallbackNeeded)
            {
                break;
            }

            var functionCalls = fcBuilder.Build().ToList();
            if (functionCalls.Count == 0)
            {
                break;
            }

            var assistantContent = new ChatMessageContent(AuthorRole.Assistant, iterationText.ToString());
            foreach (var fc in functionCalls)
            {
                assistantContent.Items.Add(fc);
            }
            chatHistory.Add(assistantContent);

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
                        "Lỗi khi thực thi tool (stream) {Plugin}.{Function}",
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

            if (emittedAnyInIteration)
            {
                fullReply.Append('\n');
                yield return new ChatStreamChunk("delta", "\n");
            }
        }

        if (streamFallbackNeeded || string.IsNullOrWhiteSpace(fullReply.ToString()))
        {
            var fallback = await AskAsync(message, userId, preferences, attachmentUrls, cancellationToken, resolvedStreamAttachments);
            if (!string.IsNullOrWhiteSpace(fallback.Reply))
            {
                yield return new ChatStreamChunk("delta", fallback.Reply);
                fullReply.Clear();
                fullReply.Append(fallback.Reply);
            }
            yield return new ChatStreamChunk("done", fullReply.ToString().Trim(), fallback.TasksUpdated);
            yield break;
        }

        yield return new ChatStreamChunk("done", fullReply.ToString().Trim(), pmPlugin?.TasksUpdated ?? false);
    }

    private static List<ChatAttachmentInput> ResolveAttachmentInputs(
        IReadOnlyList<ChatAttachmentInput>? attachments,
        IReadOnlyList<string>? attachmentUrls)
    {
        var list = new List<ChatAttachmentInput>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        if (attachments != null)
        {
            foreach (var item in attachments)
            {
                if (item == null || string.IsNullOrWhiteSpace(item.Url)) continue;
                var url = item.Url.Trim();
                if (seen.Add(url))
                {
                    list.Add(item with { Url = url });
                }
            }
        }

        if (attachmentUrls != null)
        {
            foreach (var rawUrl in attachmentUrls)
            {
                if (string.IsNullOrWhiteSpace(rawUrl)) continue;
                var url = rawUrl.Trim();
                if (seen.Add(url))
                {
                    list.Add(new ChatAttachmentInput(url));
                }
            }
        }

        return list.Take(MaxAttachmentsPerMessage).ToList();
    }

    private async Task AppendAttachmentsAsync(
        ChatMessageContentItemCollection userItems,
        IReadOnlyList<ChatAttachmentInput> attachments,
        CancellationToken cancellationToken)
    {
        var httpClient = _httpClientFactory.CreateClient();
        httpClient.Timeout = TimeSpan.FromSeconds(25);

        foreach (var attachment in attachments.Take(MaxAttachmentsPerMessage))
        {
            var rawUrl = attachment.Url;
            if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                continue;
            }

            try
            {
                using var response = await httpClient.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Không thể tải tệp đính kèm {Url} (Status={Status})", rawUrl, response.StatusCode);
                    continue;
                }

                var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
                if (bytes.Length == 0 || bytes.Length > MaxAttachmentBytes)
                {
                    continue;
                }

                var mediaType = !string.IsNullOrWhiteSpace(attachment.MimeType)
                    ? attachment.MimeType.Trim().ToLowerInvariant()
                    : (response.Content.Headers.ContentType?.MediaType ?? string.Empty).ToLowerInvariant();
                var ext = Path.GetExtension(!string.IsNullOrWhiteSpace(attachment.FileName) ? attachment.FileName : uri.AbsolutePath).ToLowerInvariant();
                var fileName = !string.IsNullOrWhiteSpace(attachment.FileName)
                    ? Path.GetFileName(attachment.FileName.Trim())
                    : Path.GetFileName(uri.AbsolutePath);
                if (string.IsNullOrWhiteSpace(fileName)) fileName = "attachment";

                if (mediaType.StartsWith("image/", StringComparison.OrdinalIgnoreCase) ||
                    ext is ".png" or ".jpg" or ".jpeg" or ".webp" or ".gif")
                {
                    var mimeType = mediaType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)
                        ? mediaType
                        : ext switch
                        {
                            ".png" => "image/png",
                            ".webp" => "image/webp",
                            ".gif" => "image/gif",
                            _ => "image/jpeg"
                        };
                    userItems.Add(new ImageContent(bytes, mimeType));
                    continue;
                }

                string? extracted = null;
                if (ext == ".txt" || mediaType.StartsWith("text/", StringComparison.OrdinalIgnoreCase))
                {
                    extracted = Encoding.UTF8.GetString(bytes);
                }
                else if (ext == ".pdf" || mediaType.Equals("application/pdf", StringComparison.OrdinalIgnoreCase))
                {
                    try
                    {
                        using var ms = new MemoryStream(bytes);
                        extracted = ExtractTextFromPdf(ms);
                    }
                    catch (Exception pdfEx)
                    {
                        _logger.LogWarning(pdfEx, "Không thể trích xuất văn bản từ PDF đính kèm: {FileName}", fileName);
                        userItems.Add(new TextContent($"\n\n[Tệp PDF đính kèm: {fileName}]\nKhông trích xuất được nội dung văn bản từ tệp PDF này (tệp có thể bị lỗi hoặc dạng ảnh scan). Hãy thông báo lịch sự và đề nghị người dùng gửi tệp .txt hoặc chụp ảnh trang cần hỏi."));
                        continue;
                    }

                    if (string.IsNullOrWhiteSpace(extracted))
                    {
                        userItems.Add(new TextContent($"\n\n[Tệp PDF đính kèm: {fileName}]\nTệp PDF không có văn bản trích xuất được (có thể là PDF dạng ảnh scan). Hãy thông báo lịch sự và đề nghị người dùng gửi tệp .txt hoặc ảnh chụp trang cần phân tích."));
                        continue;
                    }
                }
                else if (ext == ".docx" || mediaType.Contains("wordprocessingml", StringComparison.OrdinalIgnoreCase))
                {
                    using var ms = new MemoryStream(bytes);
                    extracted = ExtractTextFromDocx(ms);
                }

                if (!string.IsNullOrWhiteSpace(extracted))
                {
                    var trimmedText = extracted.Trim();
                    if (trimmedText.Length > MaxExtractedChars)
                    {
                        trimmedText = trimmedText[..MaxExtractedChars] + "\n...[Nội dung tệp đã được rút gọn]";
                    }
                    userItems.Add(new TextContent($"\n\n[Nội dung tệp đính kèm: {fileName}]\n{trimmedText}"));
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi xử lý tệp đính kèm chat: {Url}", rawUrl);
            }
        }
    }

    private static string ExtractTextFromPdf(Stream stream)
    {
        using var document = PdfDocument.Open(stream);
        var sb = new StringBuilder();
        foreach (var page in document.GetPages())
        {
            if (!string.IsNullOrWhiteSpace(page.Text))
            {
                sb.AppendLine(page.Text);
            }
        }
        return sb.ToString();
    }

    private static string ExtractTextFromDocx(Stream stream)
    {
        using var wordDoc = WordprocessingDocument.Open(stream, false);
        var body = wordDoc.MainDocumentPart?.Document?.Body;
        if (body == null) return string.Empty;

        var sb = new StringBuilder();
        foreach (var para in body.Elements<Paragraph>())
        {
            var text = para.InnerText;
            if (!string.IsNullOrWhiteSpace(text))
            {
                sb.AppendLine(text);
            }
        }
        return sb.ToString();
    }
}
