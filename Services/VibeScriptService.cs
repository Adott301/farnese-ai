using System.Net;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.ChatCompletion;
using Microsoft.SemanticKernel.Connectors.Google;
using VibeScript.Api.Models;

#pragma warning disable SKEXP0070

namespace VibeScript.Api.Services;

public interface IVibeScriptService
{
    Task<string> GenerateScriptAsync(GenerateScriptRequest request);
    Task<string> RegenerateSectionAsync(RegenerateSectionRequest request);
    Task<GenerateVariantsResponse> GenerateVariantsAsync(GenerateVariantsRequest request);
}

public class VibeScriptService : IVibeScriptService
{
    private readonly Kernel _kernel;
    private readonly ILogger<VibeScriptService> _logger;

    // Ánh xạ mã ngắn từ Frontend sang mô tả chi tiết cho AI
    private static readonly Dictionary<string, string> LengthDescriptions = new()
    {
        ["Short"]  = "Ngắn gọn, súc tích (khoảng 120-150 từ)",
        ["Medium"] = "Vừa phải (khoảng 200-250 từ)",
        ["Long"]   = "Dài, chi tiết (khoảng 400-500 từ, đủ 4 đoạn liền mạch)",
    };

    private static readonly Dictionary<string, string> StyleDescriptions = new()
    {
        ["Indie Pop"]     = "Trẻ trung, mộc mạc, giàu hình ảnh đời thường",
        ["R&B Soul"]      = "Sâu lắng, nhiều nội tâm, nhịp chậm và day dứt",
        ["Acoustic Folk"] = "Giản dị, gần gũi thiên nhiên, kể chuyện tự nhiên",
        ["Synthwave"]     = "Hoài niệm, mơ màng, hình ảnh ánh đèn neon và ký ức",
        ["Alt Rock"]      = "Mạnh mẽ, nổi loạn, cảm xúc dồn nén và bùng nổ",
    };

    public VibeScriptService(Kernel kernel, ILogger<VibeScriptService> logger)
    {
        _kernel = kernel;
        _logger = logger;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // PUBLIC API — 3 methods theo interface
    // ═══════════════════════════════════════════════════════════════════════

    /// <summary>
    /// Tạo 1 script đơn. Gọi internal helper với temperature mặc định 0.9.
    /// Giữ nguyên chữ ký để controller không bị ảnh hưởng.
    /// </summary>
    public async Task<string> GenerateScriptAsync(GenerateScriptRequest request)
    {
        try
        {
            _logger.LogInformation(
                "GenerateScript | mood: {Mood} | style: {Style} | length: {Length}",
                request.Mood, request.Style, request.Length);

            var script = await GenerateScriptInternalAsync(request, temperature: 0.9);

            _logger.LogInformation("GenerateScript completed, length: {Length} chars", script.Length);
            return script;
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi SemanticKernel HttpOperationException trong GenerateScriptAsync (StatusCode={StatusCode}): {ResponseContent}",
                httpEx.StatusCode, httpEx.ResponseContent);
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết khi gọi Gemini AI trong GenerateScriptAsync: {Message}", ex.Message);
            throw;
        }
    }

    /// <summary>
    /// Tạo VariantCount script song song với temperatures khác nhau để đa dạng output.
    /// </summary>
    public async Task<GenerateVariantsResponse> GenerateVariantsAsync(GenerateVariantsRequest request)
    {
        var count = Math.Clamp(request.VariantCount, 1, 3);

        // Temperature mỗi variant: 0.7 (chắc chắn) / 0.9 (cân bằng) / 1.0 (sáng tạo)
        double[] temperatures = [0.7, 0.9, 1.0];

        // Chuyển GenerateVariantsRequest → GenerateScriptRequest để tái dùng helper
        var baseRequest = new GenerateScriptRequest
        {
            SongLyrics     = request.SongLyrics,
            Mood           = request.Mood,
            Length         = request.Length,
            Style          = request.Style,
            OutputLanguage = request.OutputLanguage,
        };

        _logger.LogInformation(
            "GenerateVariants | count: {Count} | mood: {Mood} | temps: {Temps}",
            count, request.Mood, string.Join(", ", temperatures[..count]));

        // Gọi song song N lần — mỗi task dùng temperature riêng
        var tasks = Enumerable.Range(0, count)
            .Select(i => GenerateScriptInternalAsync(baseRequest, temperatures[i]))
            .ToArray();

        try
        {
            var results = await Task.WhenAll(tasks);

            _logger.LogInformation(
                "GenerateVariants completed | lengths: {Lens}",
                string.Join(", ", results.Select(r => r.Length)));

            return new GenerateVariantsResponse { Variants = [.. results] };
        }
        catch (HttpOperationException httpEx)
        {
            _logger.LogError(httpEx, "Lỗi SemanticKernel HttpOperationException trong GenerateVariantsAsync (StatusCode={StatusCode}): {ResponseContent}",
                httpEx.StatusCode, httpEx.ResponseContent);
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi chi tiết khi generate variants song song: {Message}", ex.Message);
            throw;
        }
    }

    /// <summary>
    /// Viết lại một đoạn được chọn, giữ nhất quán với phần còn lại của script.
    /// </summary>
    public async Task<string> RegenerateSectionAsync(RegenerateSectionRequest request)
    {
        try
        {
            var chatService = _kernel.GetRequiredService<IChatCompletionService>();

            var systemPrompt = """
                Bạn là một biên tập viên nội dung podcast âm nhạc chuyên nghiệp.
                Nhiệm vụ của bạn là VIẾT LẠI MỘT ĐOẠN DUY NHẤT được đánh dấu trong kịch bản,
                sao cho phù hợp với chỉ dẫn của người dùng và giữ nhất quán văn phong với phần còn lại.

                QUY TẮC NGHIÊM NGẶT:
                1. CHỈ trả về đúng đoạn thay thế cho phần được đánh dấu — không hơn, không kém.
                2. KHÔNG viết lại toàn bộ kịch bản.
                3. KHÔNG thêm tiêu đề, giải thích, lời dẫn hay bất kỳ văn bản nào ngoài đoạn thay thế.
                4. KHÔNG dùng dấu ngoặc kép bao ngoài kết quả.
                5. Giữ nguyên độ dài tương đương (±20%) với đoạn gốc trừ khi chỉ dẫn yêu cầu khác.
                6. Khớp hoàn toàn về giọng văn, đại từ nhân xưng và ngôn ngữ với kịch bản gốc.
                """;

            var userMessage = $"""
                KỊCH BẢN GỐC (chỉ dùng làm ngữ cảnh, KHÔNG viết lại phần này):
                ---
                {request.FullScript}
                ---

                ĐOẠN CẦN VIẾT LẠI (đây là phần bạn cần thay thế):
                ---
                {request.SelectedText}
                ---

                CHỈ DẪN: {request.Instruction}
                CẢM XÚC CHỦ ĐẠO (Mood): {request.Mood}

                Viết ngay đoạn thay thế (chỉ đoạn đó, không thêm gì khác):
                """;

            var chatHistory = new ChatHistory(systemPrompt);
            chatHistory.AddUserMessage(userMessage);

            var executionSettings = new GeminiPromptExecutionSettings
            {
                MaxTokens   = 800,
                Temperature = 0.85,
                ExtensionData = new Dictionary<string, object>
                {
                    { "maxOutputTokens", 800 }
                }
            };

            _logger.LogInformation(
                "RegenerateSection | selectedText length: {Len} | instruction: {Instr}",
                request.SelectedText.Length, request.Instruction);

            const int maxAttempts = 3;
            ChatMessageContent? result = null;
            for (int attempt = 1; attempt <= maxAttempts; attempt++)
            {
                try
                {
                    result = await chatService.GetChatMessageContentAsync(chatHistory, executionSettings);
                    break;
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

                    _logger.LogError(httpEx, "Lỗi SemanticKernel HttpOperationException trong RegenerateSectionAsync sau {Attempt}/{MaxAttempts} lần thử (StatusCode={StatusCode}): {ResponseContent}",
                        attempt, maxAttempts, httpEx.StatusCode, httpEx.ResponseContent);
                    throw;
                }
            }

            var replacement = result?.Content?.Trim() ?? string.Empty;

            _logger.LogInformation("RegenerateSection completed, replacement length: {Len}", replacement.Length);
            return replacement;
        }
        catch (Exception ex) when (ex is not HttpOperationException)
        {
            _logger.LogError(ex, "Lỗi chi tiết khi gọi Gemini AI trong RegenerateSectionAsync: {Message}", ex.Message);
            throw;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // PRIVATE — NGUỒN DUY NHẤT CHỨA TOÀN BỘ PROMPT LOGIC CHO LYRIC GENERATOR
    // ═══════════════════════════════════════════════════════════════════════

    /// <summary>
    /// Core helper — chứa toàn bộ system prompt + user message + execution settings
    /// cho Lyric Script Generator. Nhận <paramref name="temperature"/> để GenerateVariantsAsync
    /// tạo đa dạng output mà không cần duplicate prompt.
    /// <para>GenerateScriptAsync gọi với temperature = 0.9 (default).</para>
    /// <para>GenerateVariantsAsync gọi với 0.7 / 0.9 / 1.0.</para>
    /// </summary>
    private async Task<string> GenerateScriptInternalAsync(
        GenerateScriptRequest request,
        double temperature)
    {
        var chatService = _kernel.GetRequiredService<IChatCompletionService>();

        var lengthDesc = LengthDescriptions.GetValueOrDefault(request.Length, request.Length);
        var styleDesc  = StyleDescriptions.GetValueOrDefault(request.Style,   request.Style);

        var systemPrompt = """
            Bạn là một Content Creator chuyên viết kịch bản podcast âm nhạc dạng tản văn — sâu sắc, đậm chất tự sự,
            đồng cảm, mang tính triết lý nhưng không sáo rỗng. Bạn xưng "mình", gọi thính giả là "các bạn".
            Bạn thường dùng ẩn dụ tự nhiên, đan cài ca từ vào văn xuôi.

            NHIỆM VỤ: Dựa vào lời bài hát được cung cấp, viết một kịch bản tản văn/podcast HOÀN CHỈNH,
            DÀI VÀ CHI TIẾT (tối thiểu 3-4 đoạn văn liền mạch).

            CẤU TRÚC (viết liền mạch, KHÔNG ghi tiêu đề đoạn):
            1. Mở đầu: Bắt đầu THẲNG bằng một câu triết lý hoặc cảm xúc đắt giá rút ra từ lời bài hát.
               TUYỆT ĐỐI KHÔNG dùng bất kỳ câu chào kiểu: "Chào mừng...", "Xin chào...", "Hôm nay chúng ta...",
               hay nhắc đến tên series nào. KHÔNG tự bịa tên bài hát hay tên ca sĩ nếu không có trong lyrics.
            2. Phân tích sâu: Xoáy vào cảm xúc và tâm lý. Nhặt những cụm từ 2-5 từ đắt giá trong lời bài hát,
               đan cài tự nhiên vào giữa câu văn (để trong ngoặc kép "").
            3. Kết: Lời nhắn nhủ chân thành, kết thúc TỰ NHIÊN. KHÔNG dùng câu cảm ơn hay lời chào tạm biệt
               cố định. KHÔNG kết bằng "Cảm ơn..." hay bất kỳ dạng sign-off rập khuôn nào.

            NGHIÊM CẤM:
            - KHÔNG BỎ DỞ CÂU — viết trọn vẹn đến hết kịch bản.
            - KHÔNG dùng từ ngữ bạo lực, tự hại.
            - KHÔNG sao chép nguyên khối lời bài hát.
            - KHÔNG dùng gạch đầu dòng trong kịch bản.
            - KHÔNG nhắc đến bất kỳ tên series, kênh, hay chương trình nào.
            """;

        var userMessage = $"""
            THÔNG SỐ ĐIỀU HƯỚNG TỪ NGƯỜI DÙNG:
            - Độ dài mục tiêu: {lengthDesc}
            - Cảm xúc chủ đạo (Mood): {request.Mood}
            - Thể loại/Phong cách (Style): {styleDesc}
            - TÙY CHỌN NGÔN NGỮ ĐẦU RA BẮT BUỘC: {request.OutputLanguage}

            LỆNH CHUYỂN NGỮ TỐI CAO: Dù lời bài hát gốc là ngôn ngữ gì, BẠN PHẢI VIẾT TOÀN BỘ KỊCH BẢN BẰNG {request.OutputLanguage}. Hãy tự động điều chỉnh đại từ nhân xưng sao cho tự nhiên nhất với văn hóa của {request.OutputLanguage}.

            LỜI BÀI HÁT NỀN TẢNG:
            ---
            {request.SongLyrics}
            ---

            Tiến hành viết kịch bản ngay bây giờ, bắt đầu trực tiếp bằng câu triết lý mở bài:
            """;

        var chatHistory = new ChatHistory(systemPrompt);
        chatHistory.AddUserMessage(userMessage);

        var executionSettings = new GeminiPromptExecutionSettings
        {
            MaxTokens   = 8192,
            Temperature = temperature,
            ExtensionData = new Dictionary<string, object>
            {
                { "maxOutputTokens", 8192 }
            }
        };

        const int maxAttempts = 3;
        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                var result = await chatService.GetChatMessageContentAsync(chatHistory, executionSettings);
                return result.Content ?? string.Empty;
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

                _logger.LogError(httpEx, "Lỗi SemanticKernel HttpOperationException trong GenerateScriptInternalAsync sau {Attempt}/{MaxAttempts} lần thử (StatusCode={StatusCode}): {ResponseContent}",
                    attempt, maxAttempts, httpEx.StatusCode, httpEx.ResponseContent);
                throw;
            }
            catch (Exception ex) when (ex is not HttpOperationException)
            {
                _logger.LogError(ex, "Lỗi chi tiết khi gọi chatService trong GenerateScriptInternalAsync: {Message}", ex.Message);
                throw;
            }
        }

        throw new InvalidOperationException("Không thể tạo kịch bản sau khi đã thử lại tối đa.");
    }
}