using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AudioController : ControllerBase
{
    private const int MixAudioCost = 15;

    private static readonly HashSet<string> AllowedAudioExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp3", ".wav", ".ogg", ".m4a", ".webm", ".aac", ".flac"
    };

    private readonly IAudioMixingService _audioMixingService;
    private readonly IAdminService _adminService;
    private readonly ICreditService _creditService;
    private readonly IStorageService _storageService;
    private readonly AppDbContext _context;
    private readonly ILogger<AudioController> _logger;

    public AudioController(
        IAudioMixingService audioMixingService,
        IAdminService adminService,
        ICreditService creditService,
        IStorageService storageService,
        AppDbContext context,
        ILogger<AudioController> logger)
    {
        _audioMixingService = audioMixingService;
        _adminService = adminService;
        _creditService = creditService;
        _storageService = storageService;
        _context = context;
        _logger = logger;
    }

    private Guid? GetCurrentUserId()
    {
        var subClaim = User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue("sub")
                    ?? User.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub);

        if (Guid.TryParse(subClaim, out var userId))
        {
            return userId;
        }

        return null;
    }

    /// <summary>
    /// Lấy danh sách 3 file audio gần nhất của người dùng hiện tại.
    /// Endpoint: GET /api/audio/recent
    /// </summary>
    [HttpGet("recent")]
    public async Task<IActionResult> GetRecentAudio()
    {
        var userId = GetCurrentUserId();

        IQueryable<AudioHistory> query = _context.AudioHistories.AsNoTracking();

        if (userId.HasValue)
        {
            query = query.Where(a => a.UserId == userId.Value);
        }
        else
        {
            // Nếu người dùng chưa đăng nhập, trả về các audio gần nhất dạng khách / rỗng
            query = query.Where(a => a.UserId == null);
        }

        var recentAudios = await query
            .OrderByDescending(a => a.CreatedAt)
            .Take(3)
            .Select(a => new AudioHistoryDto
            {
                Id = a.Id,
                FileName = a.FileName,
                Duration = a.Duration,
                AudioUrl = a.Url,
                CreatedAt = a.CreatedAt
            })
            .ToListAsync();

        return Ok(recentAudios);
    }

    /// <summary>
    /// Lưu thông tin file audio mới vào lịch sử tạo.
    /// Endpoint: POST /api/audio/history
    /// </summary>
    [HttpPost("history")]
    public async Task<IActionResult> SaveAudioHistory([FromBody] CreateAudioHistoryRequest request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.AudioUrl))
        {
            return BadRequest("Dữ liệu audioUrl không được để trống.");
        }

        var userId = GetCurrentUserId();
        var record = new AudioHistory
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            FileName = string.IsNullOrWhiteSpace(request.FileName) ? $"Audio-{DateTime.UtcNow:yyyyMMddHHmmss}" : request.FileName,
            Duration = request.Duration ?? string.Empty,
            Url = request.AudioUrl,
            CreatedAt = DateTime.UtcNow
        };

        _context.AudioHistories.Add(record);
        await _context.SaveChangesAsync();

        return Ok(new AudioHistoryDto
        {
            Id = record.Id,
            FileName = record.FileName,
            Duration = record.Duration,
            AudioUrl = record.Url,
            CreatedAt = record.CreatedAt
        });
    }

    /// <summary>
    /// Tải lên file audio (.mp3/.wav/...) lên Supabase Storage và ghi nhận vào lịch sử.
    /// Endpoint: POST /api/audio/upload
    /// </summary>
    [HttpPost("upload")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadGeneratedAudio(
        [FromForm] IFormFile file,
        [FromForm] string? fileName,
        [FromForm] string? duration)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest("File âm thanh không hợp lệ.");
        }

        var extension = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(extension))
        {
            extension = ".mp3";
        }
        else if (!AllowedAudioExtensions.Contains(extension))
        {
            return BadRequest("Chỉ hỗ trợ các định dạng âm thanh .mp3, .wav, .ogg, .m4a, .webm, .aac hoặc .flac.");
        }

        try
        {
            var fileId = Guid.NewGuid();
            var storageFileName = $"{fileId}{extension.ToLowerInvariant()}";
            var audioUrl = await _storageService.UploadFileAsync(file, "audios", storageFileName, HttpContext.RequestAborted);

            var userId = GetCurrentUserId();
            var finalName = !string.IsNullOrWhiteSpace(fileName) ? fileName : Path.GetFileNameWithoutExtension(file.FileName);

            var record = new AudioHistory
            {
                Id = fileId,
                UserId = userId,
                FileName = finalName,
                Duration = duration ?? string.Empty,
                Url = audioUrl,
                CreatedAt = DateTime.UtcNow
            };

            _context.AudioHistories.Add(record);
            await _context.SaveChangesAsync();

            return Ok(new AudioHistoryDto
            {
                Id = record.Id,
                FileName = record.FileName,
                Duration = record.Duration,
                AudioUrl = record.Url,
                CreatedAt = record.CreatedAt
            });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogError(ex, "Lỗi cấu hình/kết nối Supabase Storage khi upload audio.");
            return StatusCode(500, new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi lưu file audio lên Supabase Storage.");
            return StatusCode(500, $"Lỗi server: {ex.Message}");
        }
    }

    /// <summary>
    /// Trộn giọng đọc Voice-Over với nhạc nền thành file Podcast hoàn chỉnh.
    /// Endpoint: POST /api/audio/mix
    /// </summary>
    [HttpPost("mix")]
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> MixAudio([FromBody] MixAudioRequest request)
    {
        if (request == null)
        {
            return BadRequest("Dữ liệu yêu cầu không hợp lệ.");
        }

        if (string.IsNullOrWhiteSpace(request.VoiceOverBase64))
        {
            return BadRequest("Thiếu dữ liệu âm thanh giọng đọc (VoiceOverBase64).");
        }

        var hasMusics = request.Musics != null && request.Musics.Count > 0;
        var hasMusicPath = !string.IsNullOrWhiteSpace(request.MusicPath);

        if (!hasMusics && !hasMusicPath)
        {
            return BadRequest("Thiếu dữ liệu nhạc nền (Musics hoặc MusicPath).");
        }

        var userId = GetCurrentUserId() ?? User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, MixAudioCost, requestId);
        }
        catch (InvalidOperationException ex)
        {
            return StatusCode(402, new { code = "INSUFFICIENT_CREDITS", message = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }

        try
        {
            var result = await _audioMixingService.MixAudioAsync(request);

            // Ghi log hoạt động người dùng
            var details = System.Text.Json.JsonSerializer.Serialize(new
            {
                fileName = result.FileName,
                format = request.IsPremium ? "wav" : "mp3",
                musicCount = request.Musics?.Count ?? (hasMusicPath ? 1 : 0),
                duckingVolume = request.MusicVolume
            });
            _ = _adminService.LogActivityAsync(userId.Value, "mix_audio", details);

            // Trả về File Stream để Frontend có thể phát hoặc tải xuống trực tiếp
            return File(result.AudioBytes, result.ContentType, result.FileName);
        }
        catch (FileNotFoundException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, MixAudioCost, requestId);
            _logger.LogWarning(ex, "Không tìm thấy file tài nguyên khi trộn âm thanh.");
            return NotFound(ex.Message);
        }
        catch (FormatException ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, MixAudioCost, requestId);
            _logger.LogWarning(ex, "Dữ liệu Base64 của Voice-Over không đúng định dạng.");
            return BadRequest("Dữ liệu Base64 của giọng đọc không hợp lệ.");
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, MixAudioCost, requestId);
            _logger.LogError(ex, "Lỗi khi xử lý trộn âm thanh qua FFmpeg.");
            return StatusCode(500, $"Đã xảy ra lỗi khi trộn âm thanh: {ex.Message}");
        }
    }
}
