using System.ComponentModel.DataAnnotations;

namespace VibeScript.Api.Models;

public class GenerateScriptRequest
{
    [Required(ErrorMessage = "SongLyrics là bắt buộc.")]
    [MaxLength(8000, ErrorMessage = "SongLyrics không được vượt quá 8000 ký tự.")]
    public string SongLyrics { get; set; } = string.Empty;

    public string Mood { get; set; } = "Dreamy";
    public string Length { get; set; } = "Medium";
    public string Style { get; set; } = "Indie Pop";
    public string OutputLanguage { get; set; } = "Vietnamese";
}