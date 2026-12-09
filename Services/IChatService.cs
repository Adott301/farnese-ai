namespace VibeScript.Api.Services;

public sealed record ChatAskResult(string Reply, bool TasksUpdated);

public interface IChatService
{
    Task<ChatAskResult> AskAsync(string message, Guid? userId = null, string? preferences = null, CancellationToken cancellationToken = default);
}
