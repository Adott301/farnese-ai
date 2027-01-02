using System.Text;
using Microsoft.Extensions.Caching.Memory;

namespace VibeScript.Api.Services;

public interface IPromptService
{
    Task<string> GetPromptAsync(string fileName, CancellationToken cancellationToken = default);
}

/// <summary>
/// Loads system prompt templates from the Prompts directory at runtime and caches them in memory.
/// </summary>
public class PromptService : IPromptService
{
    private readonly IMemoryCache _cache;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<PromptService> _logger;

    public PromptService(
        IMemoryCache cache,
        IHostEnvironment environment,
        ILogger<PromptService> logger)
    {
        _cache = cache;
        _environment = environment;
        _logger = logger;
    }

    public async Task<string> GetPromptAsync(string fileName, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(fileName))
        {
            throw new ArgumentException("Tên file prompt không được để trống.", nameof(fileName));
        }

        var safeName = Path.GetFileName(fileName.Trim());
        var cacheKey = $"PromptTemplate::{safeName}";

        if (_cache.TryGetValue(cacheKey, out string? cachedPrompt) && !string.IsNullOrEmpty(cachedPrompt))
        {
            return cachedPrompt;
        }

        var outputPath = Path.Combine(AppContext.BaseDirectory, "Prompts", safeName);
        var contentRootPath = Path.Combine(_environment.ContentRootPath, "Prompts", safeName);

        var resolvedPath = File.Exists(outputPath) ? outputPath : contentRootPath;
        if (!File.Exists(resolvedPath))
        {
            throw new FileNotFoundException(
                $"Không tìm thấy file prompt '{safeName}' trong thư mục Prompts.",
                resolvedPath);
        }

        var content = await File.ReadAllTextAsync(resolvedPath, Encoding.UTF8, cancellationToken);
        _cache.Set(cacheKey, content, new MemoryCacheEntryOptions
        {
            Priority = CacheItemPriority.NeverRemove
        });

        _logger.LogInformation("Đã nạp và cache prompt template: {FileName}", safeName);
        return content;
    }
}
