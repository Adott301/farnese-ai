using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.SemanticKernel;
using VibeScript.Api.Data;
using VibeScript.Api.Models;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

public sealed class ChatAttachmentDto
{
    public string? FileId { get; set; }
    public string? Url { get; set; }
    public string? MimeType { get; set; }
    public string? FileName { get; set; }
}

public sealed class ChatAskRequest
{
    [MaxLength(2000, ErrorMessage = "Tin nhắn tối đa 2000 ký tự.")]
    public string? Message { get; set; }

    [MaxLength(500)]
    public string? Preferences { get; set; }

    public Guid? SessionId { get; set; }

    [MaxLength(5)]
    public List<string>? AttachmentUrls { get; set; }

    [MaxLength(3, ErrorMessage = "Tối đa 3 tệp đính kèm mỗi tin nhắn.")]
    public List<ChatAttachmentDto>? Attachments { get; set; }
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
    private const int ChatImageAttachmentCost = 1; // +1 credit per image attachment (Gemini Vision)
    private const int MaxAttachmentsPerMessage = 3;
    private const long MaxChatUploadBytes = 10 * 1024 * 1024; // 10 MB

    private static readonly HashSet<string> AllowedChatMimeTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain"
    };

    private static readonly Dictionary<string, string> AllowedChatExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".gif"] = "image/gif",
        [".pdf"] = "application/pdf",
        [".txt"] = "text/plain",
    };

    private readonly IChatService _chatService;
    private readonly AppDbContext _db;
    private readonly ICreditService _creditService;
    private readonly IStorageService _storageService;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ChatController> _logger;

    public ChatController(
        IChatService chatService,
        AppDbContext db,
        ICreditService creditService,
        IStorageService storageService,
        IServiceScopeFactory scopeFactory,
        ILogger<ChatController> logger)
    {
        _chatService = chatService;
        _db = db;
        _creditService = creditService;
        _storageService = storageService;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    [HttpPost("upload")]
    [EnableRateLimiting("ai")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxChatUploadBytes)]
    public async Task<IActionResult> UploadAttachment([FromForm] IFormFile? file, CancellationToken ct)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn tệp hợp lệ để tải lên." });
        }

        if (file.Length > MaxChatUploadBytes)
        {
            return BadRequest(new { message = "Tệp vượt quá giới hạn 10 MB." });
        }

        var originalName = Path.GetFileName(file.FileName ?? string.Empty);
        var ext = Path.GetExtension(originalName)?.ToLowerInvariant() ?? string.Empty;
        var rawMime = (file.ContentType ?? string.Empty).Trim().ToLowerInvariant();

        if (!AllowedChatExtensions.TryGetValue(ext, out var extMime))
        {
            return BadRequest(new { message = "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận PNG, JPG, WEBP, GIF, PDF và TXT." });
        }

        if (!string.IsNullOrWhiteSpace(rawMime) &&
            rawMime != "application/octet-stream" &&
            !AllowedChatMimeTypes.Contains(rawMime))
        {
            return BadRequest(new { message = "Loại MIME không được hỗ trợ. Chỉ chấp nhận PNG, JPG, WEBP, GIF, PDF và TXT." });
        }

        var resolvedMime = AllowedChatMimeTypes.Contains(rawMime) ? rawMime : extMime;
        var safeBaseName = Path.GetFileNameWithoutExtension(originalName);
        safeBaseName = new string(safeBaseName
            .Where(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' or ' ')
            .ToArray())
            .Trim();
        if (string.IsNullOrWhiteSpace(safeBaseName)) safeBaseName = "attachment";
        if (safeBaseName.Length > 60) safeBaseName = safeBaseName[..60];
        var sanitizedDisplayName = $"{safeBaseName}{ext}";

        var fileId = Guid.NewGuid().ToString("N");
        var storageFileName = $"{fileId}{ext}";

        try
        {
            var url = await _storageService.UploadFileAsync(file, "chat-attachments", storageFileName, ct);
            return Ok(new
            {
                fileId,
                url,
                mimeType = resolvedMime,
                fileName = sanitizedDisplayName,
                size = file.Length,
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi upload tệp đính kèm chat (file={FileName}).", sanitizedDisplayName);
            return StatusCode(500, new { message = "Không thể tải tệp lên lúc này. Vui lòng thử lại sau." });
        }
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

        var rawMessages = await _db.ChatMessages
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

        var messages = rawMessages.Select(m =>
        {
            var parsed = ParseStoredAttachments(m.attachmentUrl);
            return new
            {
                m.id,
                m.role,
                m.content,
                attachmentUrl = parsed.FirstOrDefault()?.Url ?? m.attachmentUrl,
                attachments = parsed,
                m.thinkingTime,
                m.tasksUpdated,
                m.createdAt,
            };
        });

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
    [EnableRateLimiting("ai")]
    public async Task<IActionResult> Ask([FromBody] ChatAskRequest? request)
    {
        var hasMessage = !string.IsNullOrWhiteSpace(request?.Message);
        var normalizedAttachments = NormalizeAttachments(request);

        if (request == null || (!hasMessage && normalizedAttachments.Count == 0))
        {
            return BadRequest(new { message = "Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp." });
        }

        if ((request.Attachments?.Count ?? 0) > MaxAttachmentsPerMessage || normalizedAttachments.Count > MaxAttachmentsPerMessage)
        {
            return BadRequest(new { message = $"Tối đa {MaxAttachmentsPerMessage} tệp đính kèm mỗi tin nhắn." });
        }

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            return Unauthorized(new { message = "Không xác thực được danh tính người dùng." });
        }

        var totalCost = CalculateChatCost(normalizedAttachments);
        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, totalCost, requestId);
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
                null,
                HttpContext.RequestAborted,
                normalizedAttachments);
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

                var serializedAttachment = SerializeAttachments(normalizedAttachments);
                var userMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "user",
                    Content = trimmedMessage,
                    AttachmentUrl = serializedAttachment,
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
            await _creditService.RefundCreditsAsync(userId.Value, totalCost, requestId);
            _logger.LogWarning(httpEx, "Gemini lỗi HTTP khi trả lời ChatAgent (Status={Status}, RequestId={RequestId})", httpEx.StatusCode, requestId);
            return StatusCode(503, new { code = "AI_BUSY", message = "Trợ lý AI đang bận. Vui lòng thử lại sau ít phút." });
        }
        catch (Exception ex) when (ex is TimeoutException || (ex is OperationCanceledException && !HttpContext.RequestAborted.IsCancellationRequested))
        {
            await _creditService.RefundCreditsAsync(userId.Value, totalCost, requestId);
            _logger.LogWarning(ex, "Timeout khi gọi ChatAgent (RequestId={RequestId})", requestId);
            return StatusCode(504, new { code = "AI_TIMEOUT", message = "Trợ lý AI phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (Exception ex)
        {
            await _creditService.RefundCreditsAsync(userId.Value, totalCost, requestId);
            _logger.LogError(ex, "Lỗi nội bộ tại ChatController.Ask (RequestId={RequestId})", HttpContext.TraceIdentifier);
            return StatusCode(500, new { code = "INTERNAL_ERROR", message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." });
        }
    }

    [HttpPost("stream")]
    [EnableRateLimiting("ai")]
    public async Task AskStream([FromBody] ChatAskRequest? request)
    {
        var hasMessage = !string.IsNullOrWhiteSpace(request?.Message);
        var normalizedAttachments = NormalizeAttachments(request);

        if (request == null || (!hasMessage && normalizedAttachments.Count == 0))
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { message = "Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp." });
            return;
        }

        if ((request.Attachments?.Count ?? 0) > MaxAttachmentsPerMessage || normalizedAttachments.Count > MaxAttachmentsPerMessage)
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { message = $"Tối đa {MaxAttachmentsPerMessage} tệp đính kèm mỗi tin nhắn." });
            return;
        }

        var userId = User.GetUserId();
        if (!userId.HasValue)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            await Response.WriteAsJsonAsync(new { message = "Không xác thực được danh tính người dùng." });
            return;
        }

        var totalCost = CalculateChatCost(normalizedAttachments);
        var requestId = Request?.Headers["X-Request-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId)) requestId = Guid.NewGuid().ToString("N");

        try
        {
            await _creditService.DeductCreditsAsync(userId.Value, totalCost, requestId);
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
                await scopedCredit.RefundCreditsAsync(userId.Value, totalCost, requestId);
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
                null,
                HttpContext.RequestAborted,
                normalizedAttachments))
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

                var serializedStreamAttachment = SerializeAttachments(normalizedAttachments);
                var userMsgEntity = new ChatMessage
                {
                    Id = Guid.NewGuid(),
                    SessionId = session.Id,
                    Role = "user",
                    Content = trimmedMessage,
                    AttachmentUrl = serializedStreamAttachment,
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

    private static List<ChatAttachmentInput> NormalizeAttachments(ChatAskRequest? request)
    {
        var result = new List<ChatAttachmentInput>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        if (request?.Attachments != null)
        {
            foreach (var item in request.Attachments)
            {
                if (item == null || string.IsNullOrWhiteSpace(item.Url)) continue;
                var url = item.Url.Trim();
                if (!seen.Add(url)) continue;
                result.Add(new ChatAttachmentInput(
                    Url: url,
                    FileId: item.FileId?.Trim(),
                    MimeType: item.MimeType?.Trim().ToLowerInvariant(),
                    FileName: item.FileName?.Trim()));
            }
        }

        if (request?.AttachmentUrls != null)
        {
            foreach (var rawUrl in request.AttachmentUrls)
            {
                if (string.IsNullOrWhiteSpace(rawUrl)) continue;
                var url = rawUrl.Trim();
                if (!seen.Add(url)) continue;
                result.Add(new ChatAttachmentInput(Url: url));
            }
        }

        return result;
    }

    private static int CalculateChatCost(IReadOnlyList<ChatAttachmentInput> attachments)
    {
        var imageCount = attachments.Count(IsImageAttachment);
        return ChatMessageCost + (imageCount * ChatImageAttachmentCost);
    }

    private static bool IsImageAttachment(ChatAttachmentInput attachment)
    {
        if (!string.IsNullOrWhiteSpace(attachment.MimeType) &&
            attachment.MimeType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var ext = Path.GetExtension(!string.IsNullOrWhiteSpace(attachment.FileName) ? attachment.FileName : attachment.Url)
            .ToLowerInvariant();
        return ext is ".png" or ".jpg" or ".jpeg" or ".webp" or ".gif";
    }

    private static string? SerializeAttachments(IReadOnlyList<ChatAttachmentInput> attachments)
    {
        if (attachments.Count == 0) return null;

        var json = JsonSerializer.Serialize(attachments.Select(a => new
        {
            fileId = a.FileId,
            url = a.Url,
            mimeType = a.MimeType,
            fileName = a.FileName,
        }));

        if (json.Length <= 2048)
        {
            return json;
        }

        return attachments[0].Url.Length <= 2048 ? attachments[0].Url : null;
    }

    private static List<ChatAttachmentDto> ParseStoredAttachments(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return [];
        var trimmed = raw.Trim();

        if (trimmed.StartsWith('['))
        {
            try
            {
                var list = JsonSerializer.Deserialize<List<ChatAttachmentDto>>(trimmed, new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true
                });
                return list?.Where(a => !string.IsNullOrWhiteSpace(a.Url)).ToList() ?? [];
            }
            catch
            {
                return [];
            }
        }

        return [new ChatAttachmentDto { Url = trimmed }];
    }
}
