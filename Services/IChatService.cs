namespace VibeScript.Api.Services;

public sealed record ChatAskResult(string Reply, bool TasksUpdated);

public interface IChatService
{
    Task<ChatAskResult> AskAsync(string message, Guid? userId = null, CancellationToken cancellationToken = default);
}
