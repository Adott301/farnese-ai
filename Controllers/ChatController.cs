using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.SemanticKernel;
using VibeScript.Api.Services;

namespace VibeScript.Api.Controllers;

public sealed class ChatAskRequest
{
    [Required(ErrorMessage = "Vui lòng nhập câu hỏi.")]
    [MaxLength(2000, ErrorMessage = "Tin nhắn tối đa 2000 ký tự.")]
    public string Message { get; set; } = string.Empty;

    [MaxLength(500)]
    public string? Preferences { get; set; }
}

[ApiController]
[Route("api/[controller]")]
public class ChatController : ControllerBase
{
    private readonly IChatService _chatService;
    private readonly ILogger<ChatController> _logger;

    public ChatController(IChatService chatService, ILogger<ChatController> logger)
    {
        _chatService = chatService;
        _logger = logger;
    }

    [AllowAnonymous]
    [HttpPost("ask")]
    public async Task<IActionResult> Ask([FromBody] ChatAskRequest? request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Message))
        {
            return BadRequest(new { message = "Vui lòng nhập nội dung câu hỏi." });
        }

        try
        {
            var userId = User.GetUserId();
            var result = await _chatService.AskAsync(request.Message.Trim(), userId, request.Preferences, HttpContext.RequestAborted);
            return Ok(new { reply = result.Reply, tasksUpdated = result.TasksUpdated });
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
}
