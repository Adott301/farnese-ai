using System.ComponentModel.DataAnnotations;

namespace VibeScript.Api.Models;

public class GenerateVariantsRequest
{
    [Required(ErrorMessage = "SongLyrics là bắt buộc.")]
    [MaxLength(3000, ErrorMessage = "SongLyrics không được vượt quá 3000 ký tự.")]
    public string SongLyrics { get; set; } = string.Empty;

    public string Mood           { get; set; } = "Dreamy";
    public string Length         { get; set; } = "Medium";
    public string Style          { get; set; } = "Indie Pop";
    public string OutputLanguage { get; set; } = "Vietnamese";

    /// <summary>
    /// Số lượng variants cần tạo song song. Tối đa 3 để kiểm soát chi phí Gemini API.
    /// </summary>
    [Range(1, 3, ErrorMessage = "VariantCount phải từ 1 đến 3.")]
    public int VariantCount { get; set; } = 3;
}

public class GenerateVariantsResponse
{
    /// <summary>Danh sách N script, thứ tự tương ứng với từng lần gọi AI.</summary>
    public List<string> Variants { get; set; } = [];
}
