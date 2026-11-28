namespace VibeScript.Api.Models;

public class ExtractLyricsRequest
{
    public string Url { get; set; } = string.Empty;
}

public class ExtractLyricsResponse
{
    public string Lyrics { get; set; } = string.Empty;
    public string SourceTitle { get; set; } = string.Empty;
    public string? Message { get; set; }
}
