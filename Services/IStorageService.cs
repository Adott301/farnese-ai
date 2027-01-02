namespace VibeScript.Api.Services;

public interface IStorageService
{
    /// <summary>
    /// Uploads a file to Supabase Storage inside the target folder and returns its public URL.
    /// </summary>
    Task<string> UploadFileAsync(
        IFormFile file,
        string folder,
        string? fileName = null,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Deletes a file from Supabase Storage by its public URL or relative storage path/filename.
    /// </summary>
    Task<bool> DeleteFileAsync(
        string fileUrlOrPath,
        CancellationToken cancellationToken = default);
}
