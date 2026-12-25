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
[Authorize]
public class ChatController : ControllerBase
{
    private const int ChatMessageCost = 1;

    private readonly IChatService _chatService;
    private readonly AppDbContext _db;
    private readonly ICreditService _creditService;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ChatController> _logger;

    public ChatController(
        IChatService chatService,
        AppDbContext db,
        ICreditService creditService,
        IServiceScopeFactory scopeFactory,
        ILogger<ChatController> logger)
    {
        _chatService = chatService;
        _db = db;
        _creditService = creditService;
        _scopeFactory = scopeFactory;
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

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, ChatMessageCost, requestId);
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
            await _creditService.RefundCreditsAsync(userId.Value, ChatMessageCost, requestId);
            _logger.LogWarning(httpEx, "Gemini lỗi HTTP khi trả lời ChatAgent (Status={Status}, RequestId={RequestId})", httpEx.StatusCode, requestId);
            return StatusCode(503, new { code = "AI_BUSY", message = "Trợ lý AI đang bận. Vui lòng thử lại sau ít phút." });
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            await _creditService.RefundCreditsAsync(userId.Value, ChatMessageCost, requestId);
            _logger.LogWarning(ex, "Timeout khi gọi ChatAgent (RequestId={RequestId})", requestId);
            return StatusCode(504, new { code = "AI_TIMEOUT", message = "Trợ lý AI phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, ChatMessageCost, requestId);
            _logger.LogError(ex, "Lỗi nội bộ tại ChatController.Ask (RequestId={RequestId})", HttpContext.TraceIdentifier);
            return StatusCode(500, new { code = "INTERNAL_ERROR", message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." });
        }
    }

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

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            await Response.WriteAsJsonAsync(new { message = "Không xác thực được danh tính người dùng." });
            return;
        }

        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, ChatMessageCost, requestId);
        }
        catch (InvalidOperationException ex)
        {
            Response.StatusCode = StatusCodes.Status402PaymentRequired;
            await Response.WriteAsJsonAsync(new { code = "INSUFFICIENT_CREDITS", message = ex.Message });
            return;
        }
        catch (UnauthorizedAccessException ex)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            await Response.WriteAsJsonAsync(new { message = ex.Message });
            return;
        }

        var streamCompleted = 0;
        var refundTriggered = 0;

        async Task RefundOnceInNewScopeAsync()
        {
            if (Volatile.Read(ref streamCompleted) == 1) return;
            if (Interlocked.CompareExchange(ref refundTriggered, 1, 0) != 0) return;

            try
            {
                using var scope = _scopeFactory.CreateScope();
                var scopedCredit = scope.ServiceProvider.GetRequiredService<ICreditService>();
                await scopedCredit.RefundCreditsAsync(userId.Value, ChatMessageCost, requestId);
            }
            catch (Exception refundEx)
            {
                _logger.LogError(refundEx, "Lỗi hoàn credit khi stream ChatAgent bị gián đoạn (UserId={UserId}, RequestId={RequestId})", userId.Value, requestId);
            }
        }

        using var abortReg = HttpContext.RequestAborted.Register(() =>
        {
            _ = RefundOnceInNewScopeAsync();
        });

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
            Interlocked.Exchange(ref streamCompleted, 1);
        }
        catch (HttpOperationException httpEx)
        {
            await RefundOnceInNewScopeAsync();
            _logger.LogWarning(httpEx, "Gemini lỗi HTTP khi stream ChatAgent (Status={Status}, RequestId={RequestId})", httpEx.StatusCode, requestId);
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                await WriteEventAsync(new { type = "error", code = "AI_BUSY", message = "Trợ lý AI đang bận. Vui lòng thử lại sau ít phút." });
            }
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            await RefundOnceInNewScopeAsync();
            _logger.LogWarning(ex, "Timeout khi stream ChatAgent (RequestId={RequestId})", requestId);
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                await WriteEventAsync(new { type = "error", code = "AI_TIMEOUT", message = "Trợ lý AI phản hồi quá lâu. Vui lòng thử lại." });
            }
        }
        catch (OperationCanceledException)
        {
            await RefundOnceInNewScopeAsync();
            _logger.LogInformation("Client ngắt kết nối giữa chừng khi stream ChatAgent (RequestId={RequestId}) — đã kích hoạt hoàn credit.", requestId);
        }
        catch (Exception ex)
        {
            await RefundOnceInNewScopeAsync();
            if (!HttpContext.RequestAborted.IsCancellationRequested)
            {
                _logger.LogError(ex, "Lỗi nội bộ tại ChatController.AskStream (RequestId={RequestId})", HttpContext.TraceIdentifier);
                await WriteEventAsync(new { type = "error", code = "INTERNAL_ERROR", message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." });
            }
        }
    }
}
