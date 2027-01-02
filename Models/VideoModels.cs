namespace VibeScript.Api.Models;

public class VideoItemDto
{
    public long Id { get; set; }
    public string Url { get; set; } = string.Empty;
    public string Thumbnail { get; set; } = string.Empty;
    public int Duration { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public bool IsPremium { get; set; }
    public string Tags { get; set; } = string.Empty;
}

public class RenderVideoRequest
{
    public string VideoUrl { get; set; } = string.Empty;

    /// <summary>
    /// File âm thanh đã mix (Base64). Nếu có thì ưu tiên dùng trực tiếp.
    /// </summary>
    public string? AudioBase64 { get; set; }

    /// <summary>
    /// Giọng đọc Base64 (dùng khi chưa có AudioBase64 và cần mix cùng MusicPath).
    /// </summary>
    public string? VoiceOverBase64 { get; set; }

    /// <summary>
    /// Đường dẫn file nhạc nền trong wwwroot.
    /// </summary>
    public string? MusicPath { get; set; }

    /// <summary>
    /// Âm lượng nhạc nền (0.0 đến 1.0, mặc định 0.25).
    /// </summary>
    public double? MusicVolume { get; set; } = 0.25;

    /// <summary>
    /// Tự động tạo phụ đề từ giọng đọc (burn-in subtitle vào video).
    /// </summary>
    public bool EnableSubtitles { get; set; } = false;

    /// <summary>
    /// Ngôn ngữ nhận diện phụ đề (mặc định "auto").
    /// </summary>
    public string? SubtitleLanguage { get; set; } = "auto";
}

public class TimelineClipDto
{
    public string Url { get; set; } = string.Empty;
    public double StartSec { get; set; }
    public double DurationSec { get; set; }
    public double? TrimStartSec { get; set; }
    public double? TrimEndSec { get; set; }
}

public class RenderVideoTimelineRequest
{
    /// <summary>
    /// Danh sách các URL video theo đúng thứ tự Timeline mong muốn (legacy fallback khi Clips trống).
    /// </summary>
    public List<string> VideoUrls { get; set; } = new();

    /// <summary>
    /// Danh sách clip kèm startSec, durationSec và trimStartSec/trimEndSec (Phase 5A).
    /// </summary>
    public List<TimelineClipDto>? Clips { get; set; }

    /// <summary>
    /// File âm thanh đã mix (Base64).
    /// </summary>
    public string? AudioBase64 { get; set; }

    /// <summary>
    /// Giọng đọc Base64 (nếu chưa mix sẵn).
    /// </summary>
    public string? VoiceOverBase64 { get; set; }

    /// <summary>
    /// Đường dẫn file nhạc nền trong wwwroot.
    /// </summary>
    public string? MusicPath { get; set; }

    /// <summary>
    /// Âm lượng nhạc nền (0.0 đến 1.0, mặc định 0.25).
    /// </summary>
    public double? MusicVolume { get; set; } = 0.25;

    /// <summary>
    /// Tự động tạo phụ đề từ giọng đọc (burn-in subtitle vào video).
    /// </summary>
    public bool EnableSubtitles { get; set; } = false;

    /// <summary>
    /// Ngôn ngữ nhận diện phụ đề (mặc định "auto").
    /// </summary>
    public string? SubtitleLanguage { get; set; } = "auto";
}

public class RenderVideoResult
{
    public byte[] VideoBytes { get; set; } = Array.Empty<byte>();
    public string ContentType { get; set; } = "video/mp4";
    public string FileName { get; set; } = string.Empty;
}

/// <summary>
/// Các class phản hồi từ Pixabay Videos API
/// </summary>
public class PixabayVideoApiResponse
{
    public int Total { get; set; }
    public int TotalHits { get; set; }
    public List<PixabayVideoHit> Hits { get; set; } = new();
}

public class PixabayVideoHit
{
    public long Id { get; set; }
    public string Tags { get; set; } = string.Empty;
    public int Duration { get; set; }
    public PixabayVideoStreams Videos { get; set; } = new();
}

public class PixabayVideoStreams
{
    public PixabayStreamDetail? Large { get; set; }
    public PixabayStreamDetail? Medium { get; set; }
    public PixabayStreamDetail? Small { get; set; }
    public PixabayStreamDetail? Tiny { get; set; }
}

public class PixabayStreamDetail
{
    public string Url { get; set; } = string.Empty;
    public int Width { get; set; }
    public int Height { get; set; }
    public long Size { get; set; }
    public string Thumbnail { get; set; } = string.Empty;
}
