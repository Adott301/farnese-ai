namespace VibeScript.Api.Models;

public class MusicTrackDto
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public string AudioUrl { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public bool IsPremium { get; set; }

    /// <summary>
    /// Thời điểm bắt đầu phát nhạc (giây). Nếu null sẽ được tự động chia đều.
    /// </summary>
    public double? StartTime { get; set; }

    /// <summary>
    /// Thời điểm kết thúc phát nhạc (giây). Nếu null sẽ được tự động chia đều.
    /// </summary>
    public double? EndTime { get; set; }

    /// <summary>
    /// Âm lượng riêng cho bài nhạc này (0.0 đến 1.0). Nếu null sẽ dùng MusicVolume chung.
    /// </summary>
    public double? Volume { get; set; }
}

public class MusicCategoryDto
{
    public string Name { get; set; } = string.Empty;
    public int TrackCount { get; set; }
}
