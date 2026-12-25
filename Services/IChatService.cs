namespace VibeScript.Api.Services;

public sealed record ChatAskResult(string Reply, bool TasksUpdated);

public sealed record ChatStreamChunk(string Type, string? Text = null, bool TasksUpdated = false);

public interface IChatService
{
    Task<ChatAskResult> AskAsync(
        string message,
        Guid? userId = null,
        string? preferences = null,
        IReadOnlyList<string>? attachmentUrls = null,
        CancellationToken cancellationToken = default);

    IAsyncEnumerable<ChatStreamChunk> AskStreamAsync(
        string message,
        Guid? userId = null,
        string? preferences = null,
        IReadOnlyList<string>? attachmentUrls = null,
        CancellationToken cancellationToken = default);
}
