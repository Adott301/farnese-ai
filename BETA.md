# VibeScript Pipeline — Ghi chú phát hành Beta (`pipeline-v1-rc1`)

## 1. Cấu hình đang chạy
- **Model mặc định:** `Gemini:ModelId = gemini-3.5-flash-lite` (bắt buộc khai báo ngoài `Development`, không còn fallback `gemini-2.5-flash`).
- **Tách model theo bước:** `Gemini:Step1ModelId` và `Gemini:Step2ModelId` (mặc định bằng `Gemini:ModelId`).
- **Tham số sinh:**
  - Step 1 (`LyricsAnalysisService`): `Temperature = 0.0`, `MaxTokens = 4096`.
  - Step 2 (`RadioScriptService`): `Temperature = 0.55`, `MaxTokens = 4096`.
- **Hash mã nguồn prompt:** `Services/PromptService.cs` SHA-256 = `e45a47cd653924cbe39ad9095aab476858c9672f294865839658f4f6c128920e`.
- **Cổng chất lượng lời (`appsettings.json`):**
  - `Radio:GateMode = "Legacy"` (ngưỡng cứng: `> 30%` chung, `> 15%` khi `whisper + low`).
  - `Radio:ReviewIgnoredPolicy = "ThemeMode"`.
  - `Whisper:NoSpeechThreshold = 0.45`.
- **Chế độ chủ đề (`ForceThemeOnly`):** **Tắt** đối với luồng người dùng chính trong beta (`ForceThemeOnly = false` mặc định trên request; không đưa `action_bank.md` vào runtime).

## 2. Giới hạn đã biết (từ các vòng kiểm thử 15–19)
1. **Chưa chạy A/B model trả phí:** Vẫn đang dùng key hiện tại nên chưa có số liệu đối chiếu model mạnh hơn cùng họ trên tier trả phí.
2. **Chi tiết ngoài lyrics & độ dài ở chế độ thường:** Model đôi khi thêm chi tiết bối cảnh nhẹ ngoài lời (ví dụ *cửa sổ*, *ánh đèn*, *bàn làm việc*). Chế độ thường không ép `min_words` cứng nên một số bài ngắn hơn `300` từ (`250–295` từ) vẫn được phát hành.
3. **Từ đồng âm / lỗi ngữ cảnh tiếng Việt:** `VietnameseSyllableValidator` chỉ kiểm âm tiết hợp lệ nên không bắt các lỗi ghép từ hợp âm tiết như *"miệt mòi"*, *"Khoảng khắc"*, *"âm ím"*; lượt kiểm bằng LLM (`round18-1d`) mới ở mức đo thử, chưa bật.
4. **Chế độ chủ đề chưa sẵn sàng phát hành rộng:** Tỷ lệ retry trên `gemini-3.5-flash-lite` vẫn cao (`7/10` ở `round18-2b`), nên tiếp tục tắt trong beta.
5. **Hiển thị lỗi 429/timeout/5xx từ Gemini:** Khi hết lượt thử lại (`3` lần ở Step 1, `5` lần ở Step 2), `RadioScriptController` trả HTTP `429`/`503`/`500` dạng chuỗi thuần (không có `code` JSON) nên frontend hiển thị thông báo lỗi chung (`apiError`). Hệ thống **không trừ credit** và **không ghi hàng `RADIO_GEN`** vào `UserActivities`.

## 3. Cách tắt khẩn cấp bằng cấu hình
- **Đổi model Step 1 / Step 2 độc lập:** đặt biến môi trường `Gemini__Step1ModelId` hoặc `Gemini__Step2ModelId` (hoặc `Gemini__ModelId`).
- **Tắt fallback sang chế độ chủ đề khi người dùng bỏ qua cảnh báo review:** đặt `Radio__ReviewIgnoredPolicy=Block` (trả `422 LYRICS_UNRELIABLE` thay vì chuyển sang `ThemeMode`).
- **Siết cổng chất lượng 3 bậc:** đặt `Radio__GateMode=ThreeTier`.
- **Điều chỉnh ngưỡng im lặng Whisper:** đặt `Whisper__NoSpeechThreshold` (mặc định `0.45`).

## 4. Trường log phục vụ phân tích Beta
Các log cấu trúc trong `LyricsAnalysisService` và `RadioScriptService` ghi nhận (tuyệt đối **không** ghi nội dung lời bài hát hay `userTheme`):
- `requestId`, `parentRequestId`, `clientAction` (`STEP1_USER_FOLLOWUP`)
- `model`, `source_type` (`platform`, `confidence`), trạng thái cổng (`BLOCK` / `PASS`), `uncertainWordRatio` (`STEP1_SHADOW_GATE`)
- `round` / `maxRounds`, `retryRate`, `categories`, `violations` (`Step 2 validator stats`)
- `inTokens`, `outTokens`, `tokenSource`, `attempt` (`Step 1 tokens`, `Step 2 tokens`)
- `fixCount` (`Step 2 deterministic fixes applied`)
