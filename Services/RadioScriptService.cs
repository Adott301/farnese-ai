using System.Net;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;
using VibeScript.Api.Models;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public interface IRadioScriptService
{
    Task<string> GenerateRadioScriptAsync(GenerateRadioScriptRequest request);
}

/// <summary>
/// IRadioScriptService implementation using Google Gemini via Microsoft.SemanticKernel.
/// </summary>
public class RadioScriptService : IRadioScriptService
{
    private readonly Kernel _kernel;
    private readonly ILogger<RadioScriptService> _logger;

    private static readonly Dictionary<string, string> DurationDescriptions = new()
    {
        ["Short"] = "Ngắn gọn (khoảng 150 từ, ~1 phút đọc)",
        ["Medium"] = "Vừa phải (khoảng 350 từ, ~3 phút đọc)",
        ["Long"] = "Dài (khoảng 600 từ, ~5 phút đọc)",
    };

    private static readonly Dictionary<string, string> StyleDescriptions = new()
    {
        ["Indie Pop"]     = "Trẻ trung, mộc mạc, giàu hình ảnh đời thường",
        ["R&B Soul"]      = "Sâu lắng, nhiều nội tâm, nhịp chậm và day dứt",
        ["Acoustic Folk"] = "Giản dị, gần gũi thiên nhiên, kể chuyện tự nhiên",
        ["Synthwave"]     = "Hoài niệm, mơ màng, hình ảnh ánh đèn neon và ký ức",
        ["Alt Rock"]      = "Mạnh mẽ, nổi loạn, cảm xúc dồn nén và bùng nổ",
    };

    private static readonly Dictionary<string, string> HostToneDescriptions = new()
    {
        ["Warm"] = "Ấm áp, gần gũi, như đang trò chuyện với bạn thân",
        ["Energetic"] = "Sôi nổi, hào hứng, nhịp nhanh",
        ["Intimate"] = "Thì thầm, riêng tư, như tâm sự lúc đêm khuya",
        ["Dramatic"] = "Kịch tính, nhấn nhá, giàu cảm xúc bùng nổ",
    };

    public RadioScriptService(Kernel kernel, ILogger<RadioScriptService> logger)
    {
        _kernel = kernel;
        _logger = logger;
    }

    public async Task<string> GenerateRadioScriptAsync(GenerateRadioScriptRequest request)
    {
        try
        {
            var chatService = _kernel.GetRequiredService<IChatCompletionService>();

            var targetLength = !string.IsNullOrWhiteSpace(request.Length) ? request.Length : request.Duration;
            var durationDesc = DurationDescriptions.GetValueOrDefault(targetLength, targetLength);
            var styleDesc = !string.IsNullOrWhiteSpace(request.Style)
                ? StyleDescriptions.GetValueOrDefault(request.Style, request.Style)
                : "Tự nhiên, gần gũi";
            var targetLanguage = !string.IsNullOrWhiteSpace(request.Language)
                ? request.Language
                : (!string.IsNullOrWhiteSpace(request.OutputLanguage) ? request.OutputLanguage : "Vietnamese");
            var hostToneDesc = !string.IsNullOrWhiteSpace(request.HostTone)
                ? HostToneDescriptions.GetValueOrDefault(request.HostTone, request.HostTone)
                : "Ấm áp, gần gũi, tâm sự";

            var systemPrompt = """
                Bạn là một biên tập viên radio/podcast chuyên nghiệp, chuyên viết kịch bản dẫn chương trình
                (host script) dựa trên cảm hứng từ lời bài hát, có nhịp điệu tự nhiên, mượt mà như một bài văn nói
                để người dẫn có thể đọc trực tiếp trên sóng mà không cần người dựng âm thanh (sound engineer).

                LƯU Ý ĐẶC BIỆT VỀ DỮ LIỆU ĐẦU VÀO:
                - Lời bài hát được trích xuất tự động bằng phần mềm nhận diện giọng nói (ASR) nên sẽ bị dính liền, thiếu dấu câu, và thường xuyên sai lỗi chính tả đồng âm (ví dụ: "phán xét" bị nghe nhầm thành "phản sẽ bị").
                - Bạn phải tự động liên kết ngữ cảnh để hiểu ý nghĩa và cảm xúc thực sự của bài hát. Bỏ qua và dung túng cho các từ vựng vô nghĩa hoặc sai ngữ pháp.

                NHIỆM VỤ: Viết một kịch bản radio HOÀN CHỈNH, liền mạch, tự nhiên như lời tâm sự trực tiếp,
                thuần túy là văn bản đọc (voice-over ready).

                ĐỊNH DẠNG VĂN BẢN THUẦN TÚY:
                - Viết dưới dạng bài văn nói tự nhiên, có dấu câu, chấm phẩy và ngắt đoạn hợp lý để người đọc lấy hơi và biểu cảm tự nhiên.
                - TUYỆT ĐỐI KHÔNG sử dụng bất kỳ ký hiệu kỹ thuật nào như [MUSIC FADE IN], [MUSIC FADE OUT], [PAUSE], [BEAT DROP], hay nhãn vai trò như "HOST:".

                CẤU TRÚC KỊCH BẢN:
                1. Mở đầu: Dẫn dắt TRỰC TIẾP VÀO CẢM XÚC của bài hát, tạo sự lôi cuốn và đồng cảm ngay từ những câu đầu tiên.
                   TUYỆT ĐỐI KHÔNG dùng các câu chào hỏi rập khuôn, sáo rỗng kiểu như "Chào mừng bạn đến với...", 
                   "Khi ngôn từ trở nên bất lực...", hoặc "Hãy để âm nhạc lên tiếng".
                2. Phần thân: Phân tích cảm xúc, tâm trạng và thông điệp ẩn chứa sau ca từ như một cuộc trò chuyện, tâm sự sâu lắng giữa đêm khuya.
                3. Kết thúc: Một lời nhắn nhủ lắng đọng, ấm áp và ý nghĩa gửi gắm tới thính giả.

                NGHIÊM CẤM:
                - KHÔNG sử dụng các ký hiệu kỹ thuật như [PAUSE], [BEAT DROP], [MUSIC FADE IN/OUT], hoặc tiền tố "HOST:".
                - KHÔNG bỏ dở câu, phải viết trọn vẹn đến hết kịch bản.
                - KHÔNG dùng từ ngữ bạo lực, tự hại.
                - KHÔNG sao chép nguyên văn lời bài hát thành khối lớn.
                - KHÔNG thêm lời giải thích/preamble (như "Dưới đây là kịch bản:") trước hoặc sau kịch bản.
                - TUYỆT ĐỐI KHÔNG tự bịa ra tên bài hát, tên ca sĩ, hoặc bối cảnh nếu không có trong Lyrics được cung cấp. Hãy đi thẳng vào khai thác cảm xúc.
                """;

            var userMessage = $"""
                THÔNG SỐ ĐIỀU HƯỚNG TỪ NGƯỜI DÙNG:
                - Độ dài mục tiêu: {durationDesc}
                - Cảm xúc chủ đạo (Mood): {request.Mood}
                - Phong cách thể hiện (Style): {styleDesc}
                - TÙY CHỌN NGÔN NGỮ ĐẦU RA BẮT BUỘC: {targetLanguage}
                - Giọng điệu người dẫn: {hostToneDesc}

                LỆNH CHUYỂN NGỮ: Dù lời bài hát gốc là ngôn ngữ gì, BẠN PHẢI VIẾT TOÀN BỘ KỊCH BẢN BẰNG {targetLanguage}. Hãy dùng đại từ nhân xưng tự nhiên nhất với văn hóa của {targetLanguage}.

                LỜI BÀI HÁT NỀN TẢNG:
                ---
                {request.SongLyrics}
                ---

                Viết kịch bản radio dạng văn nói liền mạch, giàu cảm xúc ngay bây giờ (chỉ xuất văn bản lời dẫn thuần túy, không chứa ký hiệu kỹ thuật hay nhãn HOST):
                """;

            var chatHistory = new ChatHistory(systemPrompt);
            chatHistory.AddUserMessage(userMessage);

            var executionSettings = new GeminiPromptExecutionSettings
            {
                MaxTokens = 4096,
                Temperature = 0.85,
                ExtensionData = new Dictionary<string, object>
                {
                    { "maxOutputTokens", 4096 }
                }
            };

            _logger.LogInformation(
                "Gemini RadioScript | length: {Length} | mood: {Mood} | style: {Style} | lang: {Language}",
                targetLength, request.Mood, request.Style, targetLanguage);

            const int maxAttempts = 3;
            for (int attempt = 1; attempt <= maxAttempts; attempt++)
            {
                try
                {
                    var result = await chatService.GetChatMessageContentAsync(chatHistory, executionSettings);
                    var script = result.Content?.Trim() ?? string.Empty;

                    _logger.LogInformation("Radio script generated, length: {Length} chars (lần thử {Attempt})", script.Length, attempt);
                    return script;
                }
                catch (HttpOperationException httpEx)
                {
                    var isTransient = httpEx.StatusCode == HttpStatusCode.ServiceUnavailable 
                                   || httpEx.StatusCode == HttpStatusCode.TooManyRequests;

                    if (isTransient && attempt < maxAttempts)
                    {
                        _logger.LogWarning(httpEx,
                            "Gemini đang quá tải (Status: {StatusCode}), thử lại lần {Attempt}/{MaxAttempts} sau 2 giây... Chi tiết: {ResponseContent}",
                            httpEx.StatusCode, attempt + 1, maxAttempts, httpEx.ResponseContent);
                        await Task.Delay(2000);
                        continue;
                    }

                    _logger.LogError(httpEx,
                        "Lỗi SemanticKernel HttpOperationException trong RadioScriptService sau {Attempt}/{MaxAttempts} lần thử (StatusCode={StatusCode}): {ResponseContent}",
                        attempt, maxAttempts, httpEx.StatusCode, httpEx.ResponseContent);
                    throw;
                }
            }

            throw new InvalidOperationException("Không thể tạo kịch bản radio sau khi đã thử lại tối đa.");
        }
        catch (Exception ex) when (ex is not HttpOperationException)
        {
            _logger.LogError(ex, "Lỗi nghiêm trọng khi gọi Gemini AI trong RadioScriptService: {Message}", ex.Message);
            throw;
        }
    }
}