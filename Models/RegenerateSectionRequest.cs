using System.ComponentModel.DataAnnotations;

namespace VibeScript.Api.Models;

public class RegenerateSectionRequest
{
    /// <summary>Toàn bộ script hiện tại — làm ngữ cảnh để AI giữ nhất quán văn phong.</summary>
    [Required(ErrorMessage = "FullScript là bắt buộc.")]
    [MaxLength(10000, ErrorMessage = "FullScript không được vượt quá 10 000 ký tự.")]
    public string FullScript { get; set; } = string.Empty;

    /// <summary>Đoạn người dùng bôi đen, cần viết lại.</summary>
    [Required(ErrorMessage = "SelectedText là bắt buộc.")]
    [MaxLength(2000, ErrorMessage = "SelectedText không được vượt quá 2 000 ký tự.")]
    public string SelectedText { get; set; } = string.Empty;

    /// <summary>
    /// Chỉ dẫn tùy chỉnh của người dùng.
    /// Mặc định: "Viết lại đoạn này theo cách khác, giữ nguyên ý nghĩa và văn phong".
    /// </summary>
    [MaxLength(500)]
    public string Instruction { get; set; } =
        "Viết lại đoạn này theo cách khác, giữ nguyên ý nghĩa và văn phong";

    /// <summary>Mood gốc của script — đảm bảo đoạn viết lại không lạc tông.</summary>
    [MaxLength(50)]
    public string Mood { get; set; } = "Dreamy";
}

public class RegenerateSectionResponse
{
    public string ReplacementText { get; set; } = string.Empty;
}
