# VibeScript Pipeline — Ghi chú phát hành Beta (`pipeline-v1-rc3`)

## 1. Cấu hình đang chạy (`appsettings.json` + `appsettings.Beta.json`)
- **Model mặc định:** `Gemini:ModelId = gemini-3.5-flash-lite` (bắt buộc khai báo ngoài `Development`, không còn fallback `gemini-2.5-flash`).
- **Tách model theo bước:** `Gemini:Step1ModelId` và `Gemini:Step2ModelId` (mặc định bằng `Gemini:ModelId`).
- **Tham số sinh:**
  - Step 1 (`LyricsAnalysisService`): `Temperature = 0.0`, `MaxTokens = 4096`.
  - Step 2 (`RadioScriptService`): `Temperature = 0.55`, `MaxTokens = 4096`.
- **Hash nội dung prompt (SHA-256 kết hợp):** `41861780e341796e9ce248be8e0805382c8824494c22695684c8005ec33ae68a`
  - **Cách tính:** `SHA-256` (UTF-8, viết thường) của chuỗi nối bởi `\n---\n` gồm:
    1. `Prompts/LyricsAnalysis.system.txt` (`8a4d53aa491773655fe640dd81e8f20a25ca8971edc82e89fc8f8e1f4facf096`)
    2. `Prompts/RadioPodcast.system.txt` (`f62afddb3a39899d809ef5ce59b03d5156eca2a76f56cf0be5b9dc6aa04ca156`)
    3. Các hằng/hàm dựng prompt trong `Services/RadioScriptService.cs`: `DurationDescriptions`, `BuildStep2SystemRules`, `BuildForceThemePromptNote`.
- **Cổng chất lượng lời & nguồn hợp lệ (`appsettings.Beta.json`):**
  - `Radio:GateMode = "Legacy"` (ngưỡng cứng: `> 30%` chung, `> 15%` khi `whisper + low`).
  - `Radio:AllowedSources = ["manual_subs", "manual_input"]` (nguồn `auto_subs`/`whisper` trả `422 SOURCE_NOT_AVAILABLE` kèm hướng dẫn dán lời, không trừ credit).
  - `Radio:RequestTimeoutSeconds = 90` (trần tổng thời gian cho 1 request, vượt quá trả `504 AI_TIMEOUT`).
  - `Whisper:NoSpeechThreshold = 0.45`.
- **Chế độ chủ đề (`Radio:ThemeModeEnabled`):** **Tắt thật sự ở phía server** (`Radio:ThemeModeEnabled = false`). Khi cờ tắt: mọi request gửi `forceThemeOnly = true` bị từ chối với `400 THEME_MODE_DISABLED` (không trừ credit); `ReviewIgnoredPolicy = "ThemeMode"` tự động chuyển thành `"Block"` (`422 LYRICS_UNRELIABLE`); frontend ẩn nút *"Viết theo chủ đề chung"* ở lỗi 422 (đọc từ `GET /api/RadioScript/config` hoặc `NEXT_PUBLIC_THEME_MODE_ENABLED`).
- **Cổng an toàn nội dung (`SENSITIVE_CONTENT` & `SupportNote`):**
  - Từ khóa tự hại/tuyệt vọng cùng cực (`vi`/`en`, tất định): chặn trước Step 1 & trước trừ credit với `422 SENSITIVE_CONTENT`, nguồn hỗ trợ đọc từ `Safety:SupportResources:{CountryCode}` (không tự bịa số điện thoại nếu rỗng).
  - Nhóm *"buồn nặng"* (`>= 2` từ khóa cảm xúc nặng phân biệt, không có tự hại): vẫn sinh podcast ở chế độ thường và trả `SupportNote` ở trường riêng để frontend hiển thị.

## 2. Giới hạn đã biết (từ các vòng kiểm thử 15–21)
1. **Chưa chạy A/B model trả phí:** Vẫn đang dùng key hiện tại nên chưa có số liệu đối chiếu model mạnh hơn cùng họ trên tier trả phí.
2. **Chi tiết ngoài lyrics & độ dài ở chế độ thường:** Model đôi khi thêm chi tiết bối cảnh nhẹ ngoài lời (ví dụ *cửa sổ*, *ánh đèn*, *bàn làm việc*). Chế độ thường không ép `min_words` cứng; sau khi nâng mục tiêu độ dài `Medium` ở vòng 20 (`355–405` từ, `19–22` câu), median 15 bài thường tiếng Việt đạt `371.0` từ và tỷ lệ `< 300` từ giảm từ `6/15 (40.0%)` xuống `1/15 (6.7%)` (`280` từ).
3. **Từ đồng âm / lỗi ngữ cảnh tiếng Việt:** `VietnameseSyllableValidator` chỉ kiểm âm tiết hợp lệ nên không bắt các lỗi ghép từ hợp âm tiết như *"miệt mòi"*, *"Khoảng khắc"*, *"âm ím"*; lượt kiểm bằng LLM (`round18-1d`) mới ở mức đo thử, chưa bật.
4. **Chế độ chủ đề đang tắt ở beta:** Bị chặn bởi `Radio:ThemeModeEnabled = false` (`400 THEME_MODE_DISABLED`).
5. **Lỗi Gemini vs lỗi hệ thống khác:** Chỉ lỗi HTTP từ Gemini (`429` thử lại tối đa 2 lần `5s → 15s` hoặc theo `Retry-After`; `503` thử lại `3`/`5` lần) và timeout (`1` lần thử lại, trần tổng `90s`) mới trả `503 AI_BUSY` / `504 AI_TIMEOUT` kèm thông điệp chưa trừ credit. Mọi ngoại lệ khác trả `500 INTERNAL_ERROR` (thông điệp chung, không khẳng định về credit) và hoàn credit nếu lỗi xảy ra sau bước trừ credit.

## 3. Công tắc khẩn cấp bằng cấu hình
- **Tắt/bật chế độ chủ đề:** `Radio__ThemeModeEnabled` (`false` mặc định ở beta).
- **Giới hạn nguồn đầu vào:** `Radio__AllowedSources__0`, `Radio__AllowedSources__1` (mặc định beta: `manual_subs`, `manual_input`).
- **Đổi model Step 1 / Step 2 độc lập:** `Gemini__Step1ModelId`, `Gemini__Step2ModelId`, hoặc `Gemini__ModelId`.
- **Chính sách khi bỏ qua review (`ThreeTier`):** `Radio__ReviewIgnoredPolicy` (`Block` hoặc `ThemeMode`; khi `ThemeModeEnabled=false`, `ThemeMode` tự ép về `Block`).
- **Siết cổng chất lượng 3 bậc:** `Radio__GateMode=ThreeTier` (mặc định `Legacy`).
- **Trần thời gian 1 request (giây):** `Radio__RequestTimeoutSeconds` (mặc định `90`).
- **Ngưỡng im lặng Whisper:** `Whisper__NoSpeechThreshold` (mặc định `0.45`).
- **Đường dây hỗ trợ theo quốc gia:** `Safety__DefaultCountryCode` và `Safety__SupportResources__{CountryCode}__0` (để rỗng nếu chưa có nguồn chính thức).

## 4. Trường log phục vụ phân tích Beta
Các log cấu trúc trong `LyricsAnalysisService`, `RadioScriptService` và `RadioScriptController` ghi nhận (tuyệt đối **không** ghi nội dung lời bài hát hay `userTheme`):
- `requestId`, `parentRequestId`, `clientAction` (`STEP1_USER_FOLLOWUP`)
- `model`, `source_type` (`platform`, `confidence`), trạng thái cổng (`BLOCK` / `PASS`), `uncertainWordRatio` (`STEP1_SHADOW_GATE`)
- `category`, `matchCount` (`SENSITIVE_CONTENT_BLOCK`)
- `round` / `maxRounds`, `retryRate`, `categories`, `violations` (`Step 2 validator stats`)
- `inTokens`, `outTokens`, `tokenSource`, `attempt` (`Step 1 tokens`, `Step 2 tokens`)
- `fixCount` (`Step 2 deterministic fixes applied`)
- `requestId` khi xảy ra lỗi nội bộ `500 INTERNAL_ERROR`
