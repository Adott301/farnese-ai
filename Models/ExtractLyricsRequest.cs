using System.Text.Json.Serialization;

namespace VibeScript.Api.Models;

public class ExtractLyricsRequest
{
    public string Url { get; set; } = string.Empty;
    public string? Language { get; set; }
}

public class CleanTranscriptRequest
{
    public string Text { get; set; } = string.Empty;
}

public class ExtractLyricsResponse
{
    public string Lyrics { get; set; } = string.Empty;
    public string SourceTitle { get; set; } = string.Empty;
    public string? Message { get; set; }

    [JsonPropertyName("video_title")]
    public string VideoTitle { get; set; } = string.Empty;

    [JsonPropertyName("platform")]
    public string Platform { get; set; } = string.Empty;

    [JsonPropertyName("lyrics_raw")]
    public string LyricsRaw { get; set; } = string.Empty;

    [JsonPropertyName("source_type")]
    public string SourceType { get; set; } = string.Empty;

    [JsonPropertyName("uncertain_ratio")]
    public double UncertainRatio { get; set; }

    [JsonPropertyName("confidence")]
    public string Confidence { get; set; } = "high";

    [JsonPropertyName("requires_user_review")]
    public bool RequiresUserReview { get; set; }

    [JsonPropertyName("status")]
    public string Status { get; set; } = "ok";

    /// <summary>
    /// Độ phủ lời bài hát (số từ thật / phút thời lượng video/audio), null nếu không xác định được thời lượng.
    /// </summary>
    [JsonPropertyName("coverage")]
    public double? Coverage { get; set; }

    /// <summary>
    /// Tỷ lệ thời lượng audio được Silero VAD giữ lại (0.0 - 1.0), chỉ áp dụng khi nguồn là whisper.
    /// </summary>
    [JsonPropertyName("vad_coverage")]
    public double? VadCoverage { get; set; }

    [JsonIgnore]
    public bool IsInsufficient =>
        string.Equals(Status?.Trim(), "insufficient", StringComparison.OrdinalIgnoreCase);
}
