namespace VibeScript.Api.Models;

public class MixAudioRequest
{
    /// <summary>
    /// Chuỗi Base64 chứa dữ liệu âm thanh giọng đọc (có thể có prefix data:audio/...;base64, hoặc base64 thuần).
    /// </summary>
    public string VoiceOverBase64 { get; set; } = string.Empty;

    /// <summary>
    /// Đường dẫn tương đối của file nhạc nền (dùng khi chọn 1 bài duy nhất / tương thích ngược).
    /// </summary>
    public string? MusicPath { get; set; }

    /// <summary>
    /// Danh sách các bài nhạc nền (Multi-track Music, tối đa 3 bài).
    /// </summary>
    public List<MusicTrackDto>? Musics { get; set; }

    /// <summary>
    /// Chế độ phối nhạc:
    /// "sequence": Phát lần lượt nối tiếp theo thời điểm (mặc định).
    /// "parallel": Hòa âm phát song song cùng lúc (amix với âm lượng nhỏ hơn).
    /// </summary>
    public string? MixMode { get; set; } = "sequence";

    /// <summary>
    /// Trạng thái người dùng:
    /// false: Xuất file .mp3 (192kbps).
    /// true: Xuất file .wav (chất lượng cao, 16-bit PCM).
    /// </summary>
    public bool IsPremium { get; set; }

    /// <summary>
    /// Âm lượng nhạc nền (từ 0.0 đến 1.0, mặc định 0.25 tương đương 25%).
    /// </summary>
    public double? MusicVolume { get; set; } = 0.25;
}

public class MixedAudioResult
{
    public byte[] AudioBytes { get; set; } = Array.Empty<byte>();
    public string ContentType { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
}
