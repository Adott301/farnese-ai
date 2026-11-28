# 🎙️ Farnese.AI (VibeScript)

<p align="center">
  <strong>Nền tảng sáng tạo nội dung Podcast, Radio và Video tự động ứng dụng Trí tuệ Nhân tạo Đa phương tiện</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet&logoColor=white" alt=".NET 10" />
  <img src="https://img.shields.io/badge/Next.js-15-black?logo=next.js&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.0-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Semantic_Kernel-Google_Gemini-4285F4?logo=google&logoColor=white" alt="Gemini" />
</p>

---

## 📌 Giới thiệu (Overview)

**Farnese.AI** (tiền thân **VibeScript**) là giải pháp toàn diện giúp tự động hóa chu trình sáng tạo nội dung số từ khâu kịch bản, lồng tiếng, hòa âm phối khí cho đến xuất bản video. Hệ thống kết hợp sức mạnh của các mô hình AI tiên tiến (Google Gemini, Whisper AI, ElevenLabs) với kiến trúc Fullstack hiện đại giữa ASP.NET Core Web API và Next.js Frontend.

---

## 🚀 Tính năng nổi bật (Key Features)

- 📻 **Tạo kịch bản Radio & Podcast thông minh**:
  - Tự động sinh kịch bản chi tiết theo ngữ cảnh, cảm xúc, chủ đề dựa trên Google Gemini thông qua Semantic Kernel.
  - Tự động tạo các biến thể (variants), cho phép tinh chỉnh từng phân đoạn linh hoạt.
- 🗣️ **Giọng đọc AI (Voice-Over / Text-to-Speech)**:
  - Tích hợp ElevenLabs API mang đến giọng đọc truyền cảm, hỗ trợ nhiều ngữ điệu và đa ngôn ngữ.
- 🎵 **Thư viện âm nhạc & Hòa âm tự động (Audio Mixing)**:
  - Tự động lồng ghép nhạc nền theo mood (Sad, Chill, Epic, Lofi, Acoustic, Cinematic, Hopeful,...).
  - Tự động cân bằng âm lượng (audio ducking) giữa giọng đọc và nhạc nền bằng xử lý âm thanh nền tảng.
- 📝 **Tách lời & Sinh phụ đề tự động (Lyrics & Subtitles)**:
  - Tích hợp mô hình Whisper.cpp cục bộ để trích xuất âm thanh thành văn bản và tạo tệp phụ đề SRT chuẩn xác mà không phụ thuộc vào API bên thứ ba đắt đỏ.
- 🎬 **Dựng Video tự động (Video Generator)**:
  - Tự động tìm kiếm cảnh quay phù hợp thông qua Pixabay API và render timeline video podcast hoàn chỉnh.
- 🛡️ **Quản trị & Phân quyền (Admin Dashboard)**:
  - Quản lý người dùng, phân quyền (Free/Premium/Admin), giới hạn đăng nhập hàng ngày (Daily Login Limit) và ghi nhật ký hoạt động người dùng (User Activity Logs).
- 🌐 **Hỗ trợ Đa ngôn ngữ (i18n)**:
  - Giao diện thân thiện hỗ trợ 10 ngôn ngữ (Tiếng Việt, Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Hàn, Tiếng Pháp, Tiếng Đức, Tiếng Tây Ban Nha, Tiếng Bồ Đào Nha, Tiếng Nga).

---

## 🛠️ Công nghệ sử dụng (Tech Stack)

### Backend (.NET API)
- **Framework**: ASP.NET Core (.NET 10.0 Web API)
- **Cơ sở dữ liệu**: PostgreSQL (Supabase Pooler) với Entity Framework Core
- **AI Orchestration**: Microsoft Semantic Kernel & Google Gemini Chat Connector
- **Speech-to-Text**: Whisper.cpp (ggml-base / ggml-small offline model)
- **TTS**: ElevenLabs API
- **Stock Media**: Pixabay Video API
- **Bảo mật**: JWT Bearer Authentication, BCrypt Password Hashing
- **Tài liệu API**: OpenAPI / Scalar API Reference

### Frontend (Next.js Web Client)
- **Framework**: Next.js (App Router), React 19
- **Ngôn ngữ**: TypeScript
- **Styling**: Tailwind CSS, Radix UI primitives, Lucide Icons
- **Xác thực**: NextAuth.js (hỗ trợ Google OAuth và Credentials Login)
- **Đa ngôn ngữ**: `next-intl`

---

## 📂 Cấu trúc dự án (Project Structure)

```text
├── Controllers/              # ASP.NET Core API Controllers
├── Data/                     # DbContext và cấu hình Entity Framework
├── Migrations/               # Database Migrations
├── Models/                   # Data Models và DTOs
├── Properties/               # launchSettings.json cấu hình môi trường
├── Services/                 # Business logic, AI Services, Media Processing
├── wwwroot/                  # Static assets (Music library, Whisper models)
├── vibescript-web/           # Next.js Frontend application
│   ├── app/                  # Next.js App Router (pages & layouts)
│   ├── components/           # UI Components (Editor, Voice, Radio, Admin)
│   ├── hooks/                # Custom React Hooks
│   ├── lib/                  # Auth configuration và utilities
│   ├── messages/             # i18n JSON translations (10 languages)
│   ├── ui/                   # Reusable UI primitives
│   ├── .env.example          # Template biến môi trường Frontend
│   └── package.json
├── appsettings.json          # Cấu hình Backend chính (sanitized, an toàn cho git)
├── appsettings.Development.json # Cấu hình môi trường dev (đã được .gitignore)
└── README.md
```

---

## ⚙️ Hướng dẫn cài đặt & Chạy Local (Local Setup)

### Yêu cầu tiên quyết (Prerequisites)
- [.NET 10.0 SDK](https://dotnet.microsoft.com/) trở lên
- [Node.js](https://nodejs.org/) (phiên bản 18+ hoặc 20 LTS) & npm
- Cơ sở dữ liệu PostgreSQL (hoặc một project Supabase miễn phí)

---

### 1. Cấu hình & Khởi chạy Backend (.NET)

1. **Clone repository về máy**:
   ```bash
   git clone https://github.com/Adott301/farnese-ai.git
   cd farnese-ai
   ```

2. **Cấu hình môi trường**:
   - Mở file `appsettings.Development.json` (hoặc tạo mới nếu chưa có) dựa trên mẫu sau:
   ```json
   {
     "ConnectionStrings": {
       "DefaultConnection": "Host=your-postgres-host;Port=5432;Database=postgres;Username=your-username;Password=your-password;SSL Mode=Require;Trust Server Certificate=true;"
     },
     "Jwt": {
       "SecretKey": "YOUR_STRONG_SECRET_KEY_AT_LEAST_32_CHARS",
       "Issuer": "VibeScript",
       "Audience": "VibeScriptClient",
       "ExpiryMinutes": 43200
     },
     "Gemini": {
       "ApiKey": "YOUR_GEMINI_API_KEY",
       "ModelId": "gemini-2.5-flash"
     },
     "ElevenLabs": {
       "ApiKey": "YOUR_ELEVENLABS_API_KEY"
     },
     "Pixabay": {
       "ApiKey": "YOUR_PIXABAY_API_KEY"
     }
   }
   ```

3. **Cập nhật Database (Migrations)**:
   ```bash
   dotnet ef database update
   ```

4. **Chạy ứng dụng Backend**:
   ```bash
   dotnet run
   ```
   > Backend sẽ chạy mặc định tại: `http://localhost:5167`. Bạn có thể truy cập `http://localhost:5167/scalar/v1` để xem tài liệu API tương tác.

---

### 2. Cấu hình & Khởi chạy Frontend (Next.js)

1. **Di chuyển vào thư mục Frontend**:
   ```bash
   cd vibescript-web
   ```

2. **Cài đặt dependencies**:
   ```bash
   npm install
   ```

3. **Tạo biến môi trường local**:
   - Sao chép file `.env.example` thành `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   - Điền các giá trị thích hợp trong `.env.local`:
   ```env
   GOOGLE_CLIENT_ID=your_google_client_id
   GOOGLE_CLIENT_SECRET=your_google_client_secret
   NEXTAUTH_SECRET=your_custom_nextauth_secret
   NEXTAUTH_URL=http://localhost:3000
   NEXT_PUBLIC_API_URL=http://127.0.0.1:5167
   ```

4. **Khởi chạy Development Server**:
   ```bash
   npm run dev
   ```
   > Mở trình duyệt và truy cập `http://localhost:3000`.

---

## 🔒 Ghi chú Bảo mật (Security Notes)

- Toàn bộ các thông tin nhạy cảm (API Keys, Connection Strings, JWT Secrets) đã được loại bỏ khỏi `appsettings.json` và `.env.example`.
- Không bao giờ commit các tệp `.env.local` hoặc `appsettings.Development.json` lên Git.
- Hệ thống được cấu hình để từ chối khởi động nếu thiếu các biến môi trường quan trọng (Fail-fast principle).

---

## 📄 Bản quyền (License)

Dự án được phân phối dưới giấy phép riêng của tác giả. Mọi quyền được bảo lưu © 2026 Farnese.AI.
