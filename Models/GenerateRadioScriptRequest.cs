using System.ComponentModel.DataAnnotations;

namespace VibeScript.Api.Models;

public class GenerateRadioScriptRequest
{
    [Required(ErrorMessage = "SongLyrics là bắt buộc.")]
    [MaxLength(8000, ErrorMessage = "SongLyrics không được vượt quá 8000 ký tự.")]
    public string SongLyrics { get; set; } = string.Empty;

    public string Mood { get; set; } = "Dreamy";
    public string Length { get; set; } = "Medium";
    public string Duration { get; set; } = "Medium";
    public string Style { get; set; } = "Indie Pop";
    public string Language { get; set; } = "Vietnamese";
    public string OutputLanguage { get; set; } = "Vietnamese";
    public string HostTone { get; set; } = "Warm";
}