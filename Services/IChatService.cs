namespace VibeScript.Api.Services;

public interface IChatService
{
    Task<string> AskAsync(string message, CancellationToken cancellationToken = default);
}
