using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace VibeScript.Api.Models;

public class GenerateRadioScriptRequest
{
    [MaxLength(8000, ErrorMessage = "SongLyrics không được vượt quá 8000 ký tự.")]
    public string SongLyrics { get; set; } = string.Empty;

    public string? Url { get; set; }

    [JsonPropertyName("video_title")]
    public string? VideoTitle { get; set; }

    [JsonPropertyName("platform")]
    public string? Platform { get; set; }

    [JsonPropertyName("source_type")]
    public string? SourceType { get; set; }

    [JsonPropertyName("confidence")]
    public string? Confidence { get; set; }

    public string? Mood { get; set; }
    public string? Length { get; set; }
    public string? Duration { get; set; }
    public string? Style { get; set; }
    public string? Language { get; set; }
    public string? OutputLanguage { get; set; }
    public string? HostTone { get; set; }

    [JsonPropertyName("forceThemeOnly")]
    public bool ForceThemeOnly { get; set; } = false;

    [JsonPropertyName("userTheme")]
    public string? UserTheme { get; set; }

    [JsonPropertyName("parentRequestId")]
    public string? ParentRequestId { get; set; }

    [JsonPropertyName("clientAction")]
    public string? ClientAction { get; set; }

    [JsonPropertyName("reviewAcknowledged")]
    public bool ReviewAcknowledged { get; set; } = false;

    [JsonPropertyName("countryCode")]
    public string? CountryCode { get; set; }
}