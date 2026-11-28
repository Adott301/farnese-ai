namespace VibeScript.Api.Models;

public class GenerateSubtitleRequest
{
    /// <summary>
    /// File âm thanh dạng Base64 (data:audio/mp3;base64,... hoặc base64 thuần).
    /// </summary>
    public string? AudioBase64 { get; set; }

    /// <summary>
    /// Đường dẫn file âm thanh cục bộ trên server (nếu có sẵn).
    /// </summary>
    public string? AudioFilePath { get; set; }

    /// <summary>
    /// Mã ngôn ngữ nhận dạng (ví dụ: "auto", "vi", "en"). Mặc định: "auto".
    /// </summary>
    public string? Language { get; set; } = "auto";
}

public class GenerateSubtitleResponse
{
    public bool Success { get; set; }
    public string SrtContent { get; set; } = string.Empty;
    public string? Language { get; set; }
    public int SegmentCount { get; set; }
    public string? ErrorMessage { get; set; }
}

