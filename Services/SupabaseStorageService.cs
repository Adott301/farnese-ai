using System.Net.Http.Headers;
using System.Web;

namespace VibeScript.Api.Services;

/// <summary>
/// Supabase Storage implementation using the Supabase Storage v1 REST API over HttpClient.
/// </summary>
public class SupabaseStorageService : IStorageService
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<SupabaseStorageService> _logger;
    private readonly string _supabaseUrl;
    private readonly string _supabaseKey;
    private readonly string _bucketName;

    public SupabaseStorageService(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger<SupabaseStorageService> logger)
    {
        _httpClient = httpClient;
        _logger = logger;

        _supabaseUrl = (configuration["Supabase:Url"] ?? string.Empty).Trim().TrimEnd('/');
        _supabaseKey = (configuration["Supabase:Key"] ?? string.Empty).Trim();
        _bucketName = (configuration["Supabase:BucketName"] ?? "farnese-assets").Trim().Trim('/');
    }

    public async Task<string> UploadFileAsync(
        IFormFile file,
        string folder,
        string? fileName = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(file);
        if (file.Length == 0)
        {
            throw new ArgumentException("Tệp tải lên đang trống.", nameof(file));
        }

        EnsureConfigured();

        var sanitizedFolder = NormalizePathSegment(folder);
        var extension = Path.GetExtension(file.FileName)?.ToLowerInvariant() ?? string.Empty;
        var resolvedFileName = string.IsNullOrWhiteSpace(fileName)
            ? $"{Guid.NewGuid():N}{extension}"
            : Path.GetFileName(fileName.Trim());

        var objectPath = string.IsNullOrWhiteSpace(sanitizedFolder)
            ? resolvedFileName
            : $"{sanitizedFolder}/{resolvedFileName}";

        var escapedPath = EscapeObjectPath(objectPath);
        var escapedBucket = Uri.EscapeDataString(_bucketName);
        var uploadUrl = $"{_supabaseUrl}/storage/v1/object/{escapedBucket}/{escapedPath}";

        await using var stream = file.OpenReadStream();
        using var content = new StreamContent(stream);
        var mediaType = ResolveContentType(file.ContentType, extension);
        content.Headers.ContentType = new MediaTypeHeaderValue(mediaType);

        using var request = new HttpRequestMessage(HttpMethod.Post, uploadUrl)
        {
            Content = content
        };
        AddAuthHeaders(request);
        request.Headers.Add("x-upsert", "true");

        var response = await _httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            _logger.LogError(
                "Supabase Storage upload failed ({StatusCode}) for {ObjectPath}: {Body}",
                (int)response.StatusCode,
                objectPath,
                body);
            throw new InvalidOperationException(
                $"Upload lên Supabase Storage thất bại ({(int)response.StatusCode}). Hãy kiểm tra cấu hình Supabase Key và quyền của bucket '{_bucketName}'.");
        }

        return $"{_supabaseUrl}/storage/v1/object/public/{escapedBucket}/{escapedPath}";
    }

    public async Task<bool> DeleteFileAsync(
        string fileUrlOrPath,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(fileUrlOrPath))
        {
            return false;
        }

        if (!IsConfigured())
        {
            _logger.LogWarning("Supabase Storage chưa được cấu hình đầy đủ — bỏ qua thao tác xóa file.");
            return false;
        }

        var objectPath = ExtractObjectPath(fileUrlOrPath);
        if (string.IsNullOrWhiteSpace(objectPath))
        {
            return false;
        }

        var escapedPath = EscapeObjectPath(objectPath);
        var escapedBucket = Uri.EscapeDataString(_bucketName);
        var deleteUrl = $"{_supabaseUrl}/storage/v1/object/{escapedBucket}/{escapedPath}";

        using var request = new HttpRequestMessage(HttpMethod.Delete, deleteUrl);
        AddAuthHeaders(request);

        var response = await _httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            _logger.LogWarning(
                "Supabase Storage delete failed ({StatusCode}) for {ObjectPath}: {Body}",
                (int)response.StatusCode,
                objectPath,
                body);
            return false;
        }

        return true;
    }

    private bool IsConfigured()
    {
        return !string.IsNullOrWhiteSpace(_supabaseUrl)
            && !string.IsNullOrWhiteSpace(_supabaseKey)
            && !_supabaseKey.StartsWith("YOUR_SUPABASE_", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(_bucketName);
    }

    private void EnsureConfigured()
    {
        if (!IsConfigured())
        {
            throw new InvalidOperationException(
                "Thiếu cấu hình Supabase:Url, Supabase:Key hoặc Supabase:BucketName hợp lệ trong appsettings.Development.json.");
        }
    }

    private void AddAuthHeaders(HttpRequestMessage request)
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _supabaseKey);
        request.Headers.Add("apikey", _supabaseKey);
    }

    private string? ExtractObjectPath(string fileUrlOrPath)
    {
        var trimmed = fileUrlOrPath.Trim();

        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            if (!Uri.TryCreate(_supabaseUrl, UriKind.Absolute, out var baseUri) ||
                !string.Equals(uri.Host, baseUri.Host, StringComparison.OrdinalIgnoreCase))
            {
                // Ignore external URLs (e.g. Google avatar URLs or legacy localhost URLs).
                return null;
            }

            var path = HttpUtility.UrlDecode(uri.AbsolutePath).Trim('/');
            var publicPrefix = $"storage/v1/object/public/{_bucketName}/";
            var objectPrefix = $"storage/v1/object/{_bucketName}/";

            if (path.StartsWith(publicPrefix, StringComparison.OrdinalIgnoreCase))
            {
                return path[publicPrefix.Length..];
            }

            if (path.StartsWith(objectPrefix, StringComparison.OrdinalIgnoreCase))
            {
                return path[objectPrefix.Length..];
            }

            return null;
        }

        var normalized = trimmed.TrimStart('/');
        var bucketPrefix = $"{_bucketName}/";
        if (normalized.StartsWith(bucketPrefix, StringComparison.OrdinalIgnoreCase))
        {
            normalized = normalized[bucketPrefix.Length..];
        }

        return string.IsNullOrWhiteSpace(normalized) ? null : normalized;
    }

    private static string NormalizePathSegment(string folder)
    {
        if (string.IsNullOrWhiteSpace(folder))
        {
            return string.Empty;
        }

        var parts = folder
            .Replace('\\', '/')
            .Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(segment => segment is not "." and not "..");

        return string.Join('/', parts);
    }

    private static string EscapeObjectPath(string objectPath)
    {
        var segments = objectPath
            .Replace('\\', '/')
            .Split('/', StringSplitOptions.RemoveEmptyEntries);

        return string.Join('/', segments.Select(Uri.EscapeDataString));
    }

    private static string ResolveContentType(string? requestContentType, string extension)
    {
        if (!string.IsNullOrWhiteSpace(requestContentType) &&
            !string.Equals(requestContentType, "application/octet-stream", StringComparison.OrdinalIgnoreCase))
        {
            return requestContentType;
        }

        return extension switch
        {
            ".jpg" or ".jpeg" => "image/jpeg",
            ".png" => "image/png",
            ".webp" => "image/webp",
            ".gif" => "image/gif",
            ".mp3" => "audio/mpeg",
            ".wav" => "audio/wav",
            ".ogg" => "audio/ogg",
            ".m4a" => "audio/mp4",
            ".webm" => "audio/webm",
            _ => "application/octet-stream"
        };
    }
}
