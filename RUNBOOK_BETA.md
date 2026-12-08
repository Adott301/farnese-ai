# Runbook Vận Hành Beta — VibeScript API (`pipeline-v1-rc4`)

## 1. Triển khai bản Beta
- **Backend (.NET 8 / PostgreSQL):**
  - Đảm bảo biến môi trường bắt buộc đã khai báo:
    - `ASPNETCORE_ENVIRONMENT=Beta` (hoặc `Production`, có nạp `appsettings.Beta.json`)
    - `ConnectionStrings__DefaultConnection=<PostgreSQL_Connection_String>`
    - `Gemini__ApiKey=<API_KEY>`
    - `Gemini__ModelId=gemini-3.5-flash-lite` (bắt buộc ngoài `Development`)
    - `Jwt__SecretKey=<32+_char_secret>`
  - Lệnh khởi chạy:
    ```bash
    dotnet publish -c Release -o ./publish
    ASPNETCORE_ENVIRONMENT=Beta dotnet ./publish/VibeScript.Api.dll
    ```
- **Frontend (`vibescript-web`):**
  - Biến môi trường:
    - `NEXT_PUBLIC_API_URL=https://<api-domain>`
    - `NEXT_PUBLIC_THEME_MODE_ENABLED=false` (ẩn fallback chủ đề nếu `/api/RadioScript/config` chưa kịp tải)
  - Lệnh build & chạy: `npm ci && npm run build && npm run start`

## 2. Sao lưu & Khôi phục Cơ sở dữ liệu (PostgreSQL)
- **Sao lưu trước khi deploy / migrate:**
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner -f "backup_$(date +%Y%m%d_%H%M%S).dump"
  ```
- **Khôi phục khi có sự cố:**
  ```bash
  pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backup_YYYYMMDD_HHMMSS.dump
  ```
  *(Kiểm tra lại số dòng bảng `Users`, `UserActivities` và số dư `Credits` ngay sau khi restore.)*

## 3. Xem log theo `requestId`
- Mọi phản hồi `422 LYRICS_UNRELIABLE`, `200 OK` và log pipeline đều mang `requestId` (12 ký tự hex). Với lỗi `500 INTERNAL_ERROR`, `RadioScriptController` ghi `RequestId={HttpContext.TraceIdentifier}`.
- Tìm toàn bộ vết xử lý của 1 lượt gọi (tuyệt đối không có nội dung lyrics/`userTheme` trong log):
  ```bash
  grep -F "<requestId>" /var/log/vibescript-api/*.log
  ```
  Các sự kiện cần đối chiếu theo thứ tự: `STEP1_USER_FOLLOWUP` → `SENSITIVE_CONTENT_BLOCK` (nếu có) → `STEP1_SHADOW_GATE` → `Step 1 tokens` → `Step 2 validator stats` → `Step 2 tokens` → `Pipeline cost metrics`.

## 4. Công tắc tắt từng tính năng (không cần build lại)
- **Tắt/bật chế độ chủ đề:** `Radio__ThemeModeEnabled=false` (mặc định Beta; `400 THEME_MODE_DISABLED`).
- **Chặn nguồn `auto_subs` / `whisper`:** `Radio__AllowedSources__0=manual_subs`, `Radio__AllowedSources__1=manual_input` (`422 SOURCE_NOT_AVAILABLE`).
- **Đổi model Step 1 / Step 2 độc lập:** `Gemini__Step1ModelId=<model>` hoặc `Gemini__Step2ModelId=<model>`.
- **Siết cổng chất lượng 3 bậc:** `Radio__GateMode=ThreeTier` (kèm `Radio__ReviewIgnoredPolicy=Block`).
- **Đổi trần thời gian 1 request (giây):** `Radio__RequestTimeoutSeconds=90`.
- **Cập nhật kênh hỗ trợ theo quốc gia:** `Safety__DefaultCountryCode=VN`, `Safety__SupportResources__VN__0="<text>"`.

## 5. Quy trình xử lý khi người dùng báo lỗi
1. **Xin `requestId` (hoặc thời điểm + email tài khoản)** và kiểm tra bảng `UserActivities` (`ActionType LIKE 'RADIO_GEN:%'`) xem lượt đó có bị trừ credit hay không.
2. **Nếu gặp `503 AI_BUSY` / `504 AI_TIMEOUT`:** xác nhận Gemini 429/503 hoặc vượt trần `90s`; thông báo người dùng **chưa bị trừ credit** và thử lại sau ít phút. Nếu xảy ra hàng loạt, kiểm tra quota Gemini hoặc tạm đổi `Gemini__Step2ModelId`.
3. **Nếu gặp `500 INTERNAL_ERROR`:** tra log theo `RequestId` (`HttpContext.TraceIdentifier`). Nếu lỗi xảy ra sau bước trừ credit, kiểm tra xem hệ thống đã tự hoàn chưa (`RefundCreditsAsync`); nếu chưa, hoàn thủ công và kiểm tra DB/mạng.
4. **Nếu gặp `422 SOURCE_NOT_AVAILABLE` / `LYRICS_UNRELIABLE`:** hướng dẫn người dùng chuyển sang tab **Nhập tay**, dán đúng lời bài hát và bấm tạo lại (không mất credit).
