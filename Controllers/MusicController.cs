using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VibeScript.Api.Models;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class MusicController : ControllerBase
{
    private static readonly HashSet<string> AllowedAudioExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac"
    };

    private readonly IWebHostEnvironment _env;
    private readonly ILogger<MusicController> _logger;

    public MusicController(IWebHostEnvironment env, ILogger<MusicController> logger)
    {
        _env = env;
        _logger = logger;
    }

    /// <summary>
    /// Lấy danh sách toàn bộ bài nhạc hoặc lọc theo thể loại (category).
    /// Endpoint: GET /api/music/list
    /// </summary>
    [AllowAnonymous]
    [HttpGet("list")]
    public ActionResult<List<MusicTrackDto>> GetMusicList([FromQuery] string? category = null)
    {
        try
        {
            var webRoot = _env.WebRootPath;
            if (string.IsNullOrEmpty(webRoot))
            {
                webRoot = Path.Combine(_env.ContentRootPath, "wwwroot");
            }

            var musicRoot = Path.Combine(webRoot, "ListMusic");
            if (!Directory.Exists(musicRoot))
            {
                _logger.LogWarning("Thư mục âm nhạc không tồn tại: {MusicRoot}", musicRoot);
                return Ok(new List<MusicTrackDto>());
            }

            var tracks = new List<MusicTrackDto>();

            // Quét qua các thư mục con (thể loại)
            var categoryDirs = Directory.GetDirectories(musicRoot);
            foreach (var dir in categoryDirs)
            {
                var categoryName = Path.GetFileName(dir);

                // Lọc theo category nếu có tham số truyền vào
                if (!string.IsNullOrWhiteSpace(category) &&
                    !string.Equals(categoryName, category, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                var files = Directory.GetFiles(dir);
                foreach (var filePath in files)
                {
                    var extension = Path.GetExtension(filePath);
                    if (!AllowedAudioExtensions.Contains(extension))
                    {
                        continue;
                    }

                    var fileName = Path.GetFileName(filePath);
                    var fileNameWithoutExt = Path.GetFileNameWithoutExtension(fileName);

                    // Logic xác định Premium: nếu tên file chứa "_premium" thì là Premium, ngược lại là Free
                    var isPremium = fileName.Contains("_premium", StringComparison.OrdinalIgnoreCase);

                    var cleanTitle = isPremium
                        ? fileNameWithoutExt.Replace("_premium", "", StringComparison.OrdinalIgnoreCase).Trim()
                        : fileNameWithoutExt;

                    tracks.Add(new MusicTrackDto
                    {
                        Id = $"{categoryName.ToLowerInvariant()}_{fileNameWithoutExt.ToLowerInvariant()}",
                        Name = fileNameWithoutExt,
                        Title = cleanTitle,
                        Category = categoryName,
                        FileName = fileName,
                        Url = $"/ListMusic/{categoryName}/{fileName}",
                        AudioUrl = $"/ListMusic/{categoryName}/{fileName}",
                        IsPremium = isPremium
                    });
                }
            }

            return Ok(tracks);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi quét danh sách nhạc từ thư mục ListMusic");
            return StatusCode(500, "Đã xảy ra lỗi khi lấy danh sách nhạc.");
        }
    }

    /// <summary>
    /// Lấy danh sách các thể loại âm nhạc kèm số lượng bài hát.
    /// Endpoint: GET /api/music/categories
    /// </summary>
    [AllowAnonymous]
    [HttpGet("categories")]
    public ActionResult<List<MusicCategoryDto>> GetCategories()
    {
        try
        {
            var webRoot = _env.WebRootPath;
            if (string.IsNullOrEmpty(webRoot))
            {
                webRoot = Path.Combine(_env.ContentRootPath, "wwwroot");
            }

            var musicRoot = Path.Combine(webRoot, "ListMusic");
            if (!Directory.Exists(musicRoot))
            {
                return Ok(new List<MusicCategoryDto>());
            }

            var categoryDirs = Directory.GetDirectories(musicRoot);
            var result = new List<MusicCategoryDto>();

            foreach (var dir in categoryDirs)
            {
                var categoryName = Path.GetFileName(dir);
                var audioCount = Directory.GetFiles(dir)
                    .Count(file => AllowedAudioExtensions.Contains(Path.GetExtension(file)));

                result.Add(new MusicCategoryDto
                {
                    Name = categoryName,
                    TrackCount = audioCount
                });
            }

            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy danh sách thể loại nhạc");
            return StatusCode(500, "Đã xảy ra lỗi khi lấy danh sách thể loại nhạc.");
        }
    }
}
