namespace VibeScript.Api.Models;

public class AudioHistory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? UserId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string Duration { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public User? User { get; set; }
}

public class AudioHistoryDto
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string Duration { get; set; } = string.Empty;
    public string AudioUrl { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class CreateAudioHistoryRequest
{
    public string FileName { get; set; } = string.Empty;
    public string Duration { get; set; } = string.Empty;
    public string AudioUrl { get; set; } = string.Empty;
}

