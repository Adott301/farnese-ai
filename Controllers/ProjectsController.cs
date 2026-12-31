using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VibeScript.Api.Data;
using VibeScript.Api.Models;

namespace VibeScript.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ProjectsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ILogger<ProjectsController> _logger;

    public ProjectsController(AppDbContext context, ILogger<ProjectsController> logger)
    {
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
    /// Lấy danh sách các project gần đây của người dùng hiện tại (tối đa 20 mục)
    /// </summary>
    [HttpGet("recent")]
    public async Task<IActionResult> GetRecentProjects()
    {
        var userId = GetCurrentUserId();
        if (userId == null)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        try
        {
            var projects = await _context.Projects
                .AsNoTracking()
                .Where(p => p.UserId == userId.Value)
                .OrderByDescending(p => p.UpdatedAt)
                .Take(20)
                .Select(p => new ProjectDto
                {
                    Id = p.Id,
                    UserId = p.UserId,
                    Title = p.Title,
                    Type = p.Type,
                    Content = p.Content,
                    CreatedAt = p.CreatedAt,
                    UpdatedAt = p.UpdatedAt
                })
                .ToListAsync();

            return Ok(projects);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy danh sách projects gần đây của user {UserId}", userId);
            return StatusCode(500, new { message = "Không thể lấy danh sách dự án gần đây." });
        }
    }

    /// <summary>
    /// Lấy chi tiết một project theo ID
    /// </summary>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetProjectById(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        try
        {
            var project = await _context.Projects
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId.Value);

            if (project == null)
            {
                return NotFound(new { message = "Không tìm thấy dự án hoặc bạn không có quyền truy cập." });
            }

            return Ok(new ProjectDto
            {
                Id = project.Id,
                UserId = project.UserId,
                Title = project.Title,
                Type = project.Type,
                Content = project.Content,
                CreatedAt = project.CreatedAt,
                UpdatedAt = project.UpdatedAt
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lấy chi tiết project {Id} của user {UserId}", id, userId);
            return StatusCode(500, new { message = "Lỗi khi lấy chi tiết dự án." });
        }
    }

    /// <summary>
    /// Lưu kịch bản mới vào danh sách dự án của user
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> CreateProject([FromBody] CreateProjectRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        if (string.IsNullOrWhiteSpace(request.Content)
            || (request.Title?.Trim().Length ?? 0) > 256
            || (request.Type?.Trim().Length ?? 0) > 50)
        {
            return BadRequest(new { message = "Nội dung hoặc thông tin dự án không hợp lệ." });
        }

        try
        {
            var title = string.IsNullOrWhiteSpace(request.Title)
                ? CleanAndTruncateTitle(request.Content)
                : request.Title.Trim();

            var project = new Project
            {
                Id = Guid.NewGuid(),
                UserId = userId.Value,
                Title = title,
                Type = string.IsNullOrWhiteSpace(request.Type) ? "radio" : request.Type.Trim().ToLowerInvariant(),
                Content = request.Content,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            _context.Projects.Add(project);
            await _context.SaveChangesAsync();

            return Ok(new ProjectDto
            {
                Id = project.Id,
                UserId = project.UserId,
                Title = project.Title,
                Type = project.Type,
                Content = project.Content,
                CreatedAt = project.CreatedAt,
                UpdatedAt = project.UpdatedAt
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi lưu project mới cho user {UserId}", userId);
            return StatusCode(500, new { message = "Không thể lưu dự án." });
        }
    }

    /// <summary>
    /// Xóa một dự án
    /// </summary>
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> UpdateProject(Guid id, [FromBody] UpdateProjectRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
        {
            return Unauthorized(new { message = "User identity could not be verified." });
        }

        if (string.IsNullOrWhiteSpace(request.Title)
            || request.Title.Length > 256
            || string.IsNullOrWhiteSpace(request.Content)
            || (request.Type?.Length ?? 0) > 50)
        {
            return BadRequest(new { message = "Project title/content are invalid or exceed supported limits." });
        }

        try
        {
            var project = await _context.Projects
                .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId.Value);

            if (project == null)
            {
                return NotFound(new { message = "Project not found or access denied." });
            }

            project.Title = request.Title.Trim();
            project.Type = string.IsNullOrWhiteSpace(request.Type) ? "radio" : request.Type.Trim().ToLowerInvariant();
            project.Content = request.Content;
            project.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            return Ok(new ProjectDto
            {
                Id = project.Id,
                UserId = project.UserId,
                Title = project.Title,
                Type = project.Type,
                Content = project.Content,
                CreatedAt = project.CreatedAt,
                UpdatedAt = project.UpdatedAt
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to update project {Id} for user {UserId}", id, userId);
            return StatusCode(500, new { message = "Could not update project." });
        }
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteProject(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        try
        {
            var project = await _context.Projects
                .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId.Value);

            if (project == null)
            {
                return NotFound(new { message = "Không tìm thấy dự án để xóa." });
            }

            _context.Projects.Remove(project);
            await _context.SaveChangesAsync();

            return Ok(new { message = "Đã xóa dự án thành công.", id });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi khi xóa project {Id} của user {UserId}", id, userId);
            return StatusCode(500, new { message = "Không thể xóa dự án." });
        }
    }

    private static string CleanAndTruncateTitle(string scriptContent)
    {
        var cleaned = System.Text.RegularExpressions.Regex.Replace(scriptContent, @"\[.*?\]", "")
            .Replace("HOST:", "")
            .Trim();

        cleaned = System.Text.RegularExpressions.Regex.Replace(cleaned, @"\s+", " ");

        if (string.IsNullOrWhiteSpace(cleaned)) return "Kịch bản chưa đặt tên";
        if (cleaned.Length <= 40) return cleaned;
        return cleaned.Substring(0, 40).TrimEnd() + "…";
    }
}

