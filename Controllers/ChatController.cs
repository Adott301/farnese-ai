using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.SemanticKernel;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

public sealed class ChatAskRequest
{
    [MaxLength(2000, ErrorMessage = "Tin nhắn tối đa 2000 ký tự.")]
    public string? Message { get; set; }

    [MaxLength(500)]
    public string? Preferences { get; set; }

    public Guid? SessionId { get; set; }

    [MaxLength(5)]
    public List<string>? AttachmentUrls { get; set; }
}

public sealed class UpdateChatSessionRequest
{
    [MaxLength(256)]
    public string? Title { get; set; }
    public bool? IsPinned { get; set; }
}

public sealed class UpdateChatMessageRequest
{
    [Required(ErrorMessage = "Nội dung tin nhắn không được để trống.")]
    [MaxLength(10000, ErrorMessage = "Nội dung tin nhắn tối đa 10000 ký tự.")]
    public string Content { get; set; } = string.Empty;
}

public sealed record ChatAskResponse(
    [property: JsonPropertyName("reply")] string Reply,
    [property: JsonPropertyName("tasksUpdated")] bool TasksUpdated,
    [property: JsonPropertyName("thinkingTime")] int ThinkingTime,
    [property: JsonPropertyName("sessionId")] Guid? SessionId,
    [property: JsonPropertyName("sessionTitle")] string? SessionTitle,
    [property: JsonPropertyName("userMessageId")] Guid? UserMessageId,
    [property: JsonPropertyName("assistantMessageId")] Guid? AssistantMessageId);

[ApiController]
[Route("api/[controller]")]
public class ChatController : ControllerBase
{
    private readonly IChatService _chatService;
    private readonly AppDbContext _db;
    private readonly ILogger<ChatController> _logger;

    public ChatController(IChatService chatService, AppDbContext db, ILogger<ChatController> logger)
    {
        _chatService = chatService;
        _db = db;
        _logger = logger;
    }

    [Authorize]
    [HttpGet("sessions")]
    public async Task<IActionResult> GetSessions(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId == null) return Unauthorized();

        var sessions = await _db.ChatSessions
            .AsNoTracking()
            .Where(s => s.UserId == userId.Value)
            .OrderByDescending(s => s.IsPinned)
            .ThenByDescending(s => s.UpdatedAt)
            .Select(s => new
            {
                id = s.Id,
                title = s.Title,
                isPinned = s.IsPinned,
                createdAt = new DateTimeOffset(DateTime.SpecifyKind(s.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
                updatedAt = new DateTimeOffset(DateTime.SpecifyKind(s.UpdatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
            })
            .ToListAsync(ct);

        return Ok(sessions);
    }

    [Authorize]
    [HttpGet("sessions/{id:guid}/messages")]
    public async Task<IActionResult> GetSessionMessages(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId == null) return Unauthorized();

        var ownsSession = await _db.ChatSessions
            .AsNoTracking()
            .AnyAsync(s => s.Id == id && s.UserId == userId.Value, ct);

        if (!ownsSession)
        {
            return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });
        }

        var messages = await _db.ChatMessages
            .AsNoTracking()
            .Where(m => m.SessionId == id)
            .OrderBy(m => m.CreatedAt)
            .Select(m => new
            {
                id = m.Id,
                role = m.Role,
                content = m.Content,
                attachmentUrl = m.AttachmentUrl,
                thinkingTime = m.ThinkingTime,
                tasksUpdated = m.TasksUpdated,
                createdAt = new DateTimeOffset(DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
            })
            .ToListAsync(ct);

        return Ok(messages);
    }

    [Authorize]
    [HttpPatch("sessions/{id:guid}")]
    public async Task<IActionResult> UpdateSession(Guid id, [FromBody] UpdateChatSessionRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId == null) return Unauthorized();

        var session = await _db.ChatSessions
            .FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId.Value, ct);

        if (session == null)
        {
            return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });
        }

        if (!string.IsNullOrWhiteSpace(request.Title))
        {
            session.Title = request.Title.Trim();
        }
        if (request.IsPinned.HasValue)
        {
            session.IsPinned = request.IsPinned.Value;
        }
        session.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(new { id = session.Id, title = session.Title, isPinned = session.IsPinned });
    }

    [Authorize]
    [HttpDelete("sessions/{id:guid}")]
    public async Task<IActionResult> DeleteSession(Guid id, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId == null) return Unauthorized();

        var session = await _db.ChatSessions
            .FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId.Value, ct);

        if (session == null)
        {
            return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });
        }

        _db.ChatSessions.Remove(session);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [Authorize]
    [HttpPatch("messages/{id:guid}")]
    public async Task<IActionResult> UpdateMessage(Guid id, [FromBody] UpdateChatMessageRequest? request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId == null) return Unauthorized();

        if (request == null || string.IsNullOrWhiteSpace(request.Content))
        {
            return BadRequest(new { message = "Nội dung tin nhắn không được để trống." });
        }

        var message = await _db.ChatMessages
            .Include(m => m.Session)
            .FirstOrDefaultAsync(m => m.Id == id && m.Session != null && m.Session.UserId == userId.Value, ct);

        if (message == null)
        {
            return NotFound(new { message = "Không tìm thấy tin nhắn." });
        }

        message.Content = request.Content.Trim();
        if (message.Session != null)
        {
            message.Session.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(ct);
        return Ok(new { id = message.Id, content = message.Content });
    }

    [AllowAnonymous]
    [HttpPost("ask")]
    public async Task<IActionResult> Ask([FromBody] ChatAskRequest? request)
    {
        var hasMessage = !string.IsNullOrWhiteSpace(request?.Message);
        var validAttachments = request?.AttachmentUrls?
            .Where(u => !string.IsNullOrWhiteSpace(u))
            .Select(u => u.Trim())
            .ToList() ?? [];

        if (request == null || (!hasMessage && validAttachments.Count == 0))
        {
            return BadRequest(new { message = "Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp." });
        }

        try
        {
            var userId = User.GetUserId();
            var trimmedMessage = request.Message?.Trim() ?? string.Empty;
            var sw = Stopwatch.StartNew();
            var result = await _chatService.AskAsync(
                trimmedMessage,
                userId,
                request.Preferences,
                validAttachments,
                HttpContext.RequestAborted);
            sw.Stop();
            var thinkingTime = Math.Max(1, (int)Math.Round(sw.Elapsed.TotalSeconds));

            Guid? savedSessionId = null;
            string? savedSessionTitle = null;
            Guid? savedUserMessageId = null;
            Guid? savedAssistantMessageId = null;

            if (userId != null)
            {
                ChatSession? session = null;
                if (request.SessionId.HasValue && request.SessionId.Value != Guid.Empty)
                {
                    session = await _db.ChatSessions
                        .FirstOrDefaultAsync(s => s.Id == request.SessionId.Value && s.UserId == userId.Value, HttpContext.RequestAborted);
                }

                var now = DateTime.UtcNow;
                var rawTitleSource = !string.IsNullOrWhiteSpace(trimmedMessage)
                    ? trimmedMessage
                    : "Phân tích tệp đính kèm";
                var autoTitle = rawTitleSource.Length > 48
                    ? rawTitleSource[..48].TrimEnd() + "..."
                    : rawTitleSource;

                if (session == null)
                {
                    session = new ChatSession
                    {
                        Id = Guid.NewGuid(),
                        UserId = userId.Value,
                        Title = string.IsNullOrWhiteSpace(autoTitle) ? "New Chat" : autoTitle,
                        CreatedAt = now,
                        UpdatedAt = now,
                    };
                    _db.ChatSessions.Add(session);
                }
                else
                {
                    if (string.IsNullOrWhiteSpace(session.Title) || session.Title == "New Chat")
                    {
                        if (!string.IsNullOrWhiteSpace(autoTitle))
                        {
                            session.Title = autoTitle;
                        }
                    }
                    session.UpdatedAt = now;
                }

                var primaryAttachment = validAttachments.FirstOrDefault();
                var userMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "user",
                    Content = trimmedMessage,
                    AttachmentUrl = primaryAttachment,
                    CreatedAt = now,
                };
                var assistantMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "assistant",
                    Content = result.Reply,
                    ThinkingTime = thinkingTime,
                    TasksUpdated = result.TasksUpdated,
                    CreatedAt = now.AddMilliseconds(1),
                };

                _db.ChatMessages.Add(userMsgEntity);
                _db.ChatMessages.Add(assistantMsgEntity);

                await _db.SaveChangesAsync(HttpContext.RequestAborted);
                savedSessionId = session.Id;
                savedSessionTitle = session.Title;
                savedUserMessageId = userMsgEntity.Id;
                savedAssistantMessageId = assistantMsgEntity.Id;
            }

            var response = new ChatAskResponse(
                result.Reply,
                result.TasksUpdated,
                thinkingTime,
                savedSessionId,
                savedSessionTitle,
                savedUserMessageId,
                savedAssistantMessageId);
            _logger.LogInformation(
                "Chat ask response ready (SessionId={SessionId}, ReplyLength={ReplyLength}, TasksUpdated={TasksUpdated})",
                response.SessionId,
                response.Reply.Length,
                response.TasksUpdated);
            return Ok(response);
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogWarning(httpEx, "Gemini lỗi HTTP khi trả lời ChatAgent (Status={Status})", httpEx.StatusCode);
            return StatusCode(503, new { code = "AI_BUSY", message = "Trợ lý AI đang bận. Vui lòng thử lại sau ít phút." });
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            _logger.LogWarning(ex, "Timeout khi gọi ChatAgent");
            return StatusCode(504, new { code = "AI_TIMEOUT", message = "Trợ lý AI phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi nội bộ tại ChatController.Ask (RequestId={RequestId})", HttpContext.TraceIdentifier);
            return StatusCode(500, new { code = "INTERNAL_ERROR", message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." });
        }
    }

    [AllowAnonymous]
    [HttpPost("stream")]
    public async Task AskStream([FromBody] ChatAskRequest? request)
    {
        var hasMessage = !string.IsNullOrWhiteSpace(request?.Message);
        var validAttachments = request?.AttachmentUrls?
            .Where(u => !string.IsNullOrWhiteSpace(u))
            .Select(u => u.Trim())
            .ToList() ?? [];

        if (request == null || (!hasMessage && validAttachments.Count == 0))
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { message = "Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp." });
            return;
        }

        Response.Headers.ContentType = "text/event-stream; charset=utf-8";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers.Connection = "keep-alive";
        Response.Headers["X-Accel-Buffering"] = "no";

        async Task WriteEventAsync(object payload)
        {
            var json = JsonSerializer.Serialize(payload);
            await Response.WriteAsync($"data: {json}\n\n", HttpContext.RequestAborted);
            await Response.Body.FlushAsync(HttpContext.RequestAborted);
        }

        try
        {
            var userId = User.GetUserId();
            var trimmedMessage = request.Message?.Trim() ?? string.Empty;
            var sw = Stopwatch.StartNew();

            var finalReply = string.Empty;
            var tasksUpdated = false;

            await foreach (var chunk in _chatService.AskStreamAsync(
                trimmedMessage,
                userId,
                request.Preferences,
                validAttachments,
                HttpContext.RequestAborted))
            {
                if (chunk.Type == "delta" && !string.IsNullOrEmpty(chunk.Text))
                {
                    finalReply += chunk.Text;
                    await WriteEventAsync(new { type = "delta", text = chunk.Text });
                }
                else if (chunk.Type == "done")
                {
                    if (!string.IsNullOrWhiteSpace(chunk.Text))
                    {
                        finalReply = chunk.Text;
                    }
                    tasksUpdated = chunk.TasksUpdated;
                }
            }

            sw.Stop();
            var thinkingTime = Math.Max(1, (int)Math.Round(sw.Elapsed.TotalSeconds));
            finalReply = finalReply.Trim();
            if (string.IsNullOrWhiteSpace(finalReply))
            {
                finalReply = "Mình chưa nhận được phản hồi rõ ràng, bạn thử hỏi lại cụ thể hơn nhé!";
                await WriteEventAsync(new { type = "delta", text = finalReply });
            }

            Guid? savedSessionId = null;
            string? savedSessionTitle = null;
            Guid? savedUserMessageId = null;
            Guid? savedAssistantMessageId = null;

            if (userId != null)
            {
                ChatSession? session = null;
                if (request.SessionId.HasValue && request.SessionId.Value != Guid.Empty)
                {
                    session = await _db.ChatSessions
                        .FirstOrDefaultAsync(s => s.Id == request.SessionId.Value && s.UserId == userId.Value, HttpContext.RequestAborted);
                }

                var now = DateTime.UtcNow;
                var rawTitleSource = !string.IsNullOrWhiteSpace(trimmedMessage)
                    ? trimmedMessage
                    : "Phân tích tệp đính kèm";
                var autoTitle = rawTitleSource.Length > 48
                    ? rawTitleSource[..48].TrimEnd() + "..."
                    : rawTitleSource;

                if (session == null)
                {
                    session = new ChatSession
                    {
                        Id = Guid.NewGuid(),
                        UserId = userId.Value,
                        Title = string.IsNullOrWhiteSpace(autoTitle) ? "New Chat" : autoTitle,
                        CreatedAt = now,
                        UpdatedAt = now,
                    };
                    _db.ChatSessions.Add(session);
                }
                else
                {
                    if (string.IsNullOrWhiteSpace(session.Title) || session.Title == "New Chat")
                    {
                        if (!string.IsNullOrWhiteSpace(autoTitle))
                        {
                            session.Title = autoTitle;
                        }
                    }
                    session.UpdatedAt = now;
                }

                var primaryAttachment = validAttachments.FirstOrDefault();
                var userMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "user",
                    Content = trimmedMessage,
                    AttachmentUrl = primaryAttachment,
                    CreatedAt = now,
                };
                var assistantMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "assistant",
                    Content = finalReply,
                    ThinkingTime = thinkingTime,
                    TasksUpdated = tasksUpdated,
                    CreatedAt = now.AddMilliseconds(1),
                };

                _db.ChatMessages.Add(userMsgEntity);
                _db.ChatMessages.Add(assistantMsgEntity);
                await _db.SaveChangesAsync(HttpContext.RequestAborted);

                savedSessionId = session.Id;
                savedSessionTitle = session.Title;
                savedUserMessageId = userMsgEntity.Id;
                savedAssistantMessageId = assistantMsgEntity.Id;
            }

            await WriteEventAsync(new
            {
                type = "done",
                reply = finalReply,
                tasksUpdated,
                thinkingTime,
                sessionId = savedSessionId,
                sessionTitle = savedSessionTitle,
                userMessageId = savedUserMessageId,
                assistantMessageId = savedAssistantMessageId,
            });
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogWarning(httpEx, "Gemini lỗi HTTP khi stream ChatAgent (Status={Status})", httpEx.StatusCode);
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                await WriteEventAsync(new { type = "error", code = "AI_BUSY", message = "Trợ lý AI đang bận. Vui lòng thử lại sau ít phút." });
            }
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            _logger.LogWarning(ex, "Timeout khi stream ChatAgent");
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                await WriteEventAsync(new { type = "error", code = "AI_TIMEOUT", message = "Trợ lý AI phản hồi quá lâu. Vui lòng thử lại." });
            }
        }
        catch (Exception ex)
        {
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                _logger.LogError(ex, "Lỗi nội bộ tại ChatController.AskStream (RequestId={RequestId})", HttpContext.TraceIdentifier);
                await WriteEventAsync(new { type = "error", code = "INTERNAL_ERROR", message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." });
            }
        }
    }
}
