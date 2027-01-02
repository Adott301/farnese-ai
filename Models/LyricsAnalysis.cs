using System.Text.Json.Serialization;

namespace VibeScript.Api.Models;

public class LyricsAnalysis
{
    [JsonPropertyName("status")]
    public string Status { get; set; } = string.Empty;

    [JsonPropertyName("data_reliability")]
    public string DataReliability { get; set; } = "high";

    [JsonPropertyName("reason_if_insufficient")]
    public string ReasonIfInsufficient { get; set; } = string.Empty;

    [JsonPropertyName("language")]
    public string Language { get; set; } = string.Empty;

    [JsonPropertyName("cleaned_lyrics")]
    public string CleanedLyrics { get; set; } = string.Empty;

    [JsonPropertyName("chorus_notes")]
    public string ChorusNotes { get; set; } = string.Empty;

    [JsonPropertyName("uncertain")]
    public List<string> Uncertain { get; set; } = new();

    [JsonPropertyName("main_theme")]
    public string MainTheme { get; set; } = string.Empty;

    [JsonPropertyName("core_message")]
    public string CoreMessage { get; set; } = string.Empty;

    [JsonPropertyName("emotion_arc")]
    public List<string> EmotionArc { get; set; } = new();

    [JsonPropertyName("narrator_perspective")]
    public string NarratorPerspective { get; set; } = string.Empty;

    [JsonPropertyName("key_images")]
    public List<string> KeyImages { get; set; } = new();

    [JsonPropertyName("contradictions")]
    public List<LyricsContradiction> Contradictions { get; set; } = new();

    [JsonPropertyName("inspiration_angle")]
    public string InspirationAngle { get; set; } = string.Empty;

    [JsonIgnore]
    public string SourceLyricsRaw { get; set; } = string.Empty;

    [JsonIgnore]
    public string SourceLyricsPrepared { get; set; } = string.Empty;

    [JsonIgnore]
    public bool IsInsufficient =>
        string.Equals(Status?.Trim(), "insufficient", StringComparison.OrdinalIgnoreCase);
}

public class LyricsContradiction
{
    [JsonPropertyName("part")]
    public string Part { get; set; } = string.Empty;

    [JsonPropertyName("handling")]
    public string Handling { get; set; } = string.Empty;
}
