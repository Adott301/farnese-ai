# 🎙️ Farnese.AI (VibeScript)

<p align="center">
  <strong>An AI-Powered Multimedia Content Generation Platform for Automated Podcasts, Radio Shows, and Social Media Videos.</strong>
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

## 📌 Overview

**Farnese.AI** (formerly **VibeScript**) is an end-to-end fullstack platform designed to automate the entire lifecycle of multimedia digital content creation — spanning contextual scriptwriting, emotional neural voice synthesis, dynamic background music mixing, local speech-to-text extraction, and automated video timeline rendering.

Engineered with high performance and security in mind, the platform combines a robust **ASP.NET Core (.NET 10)** backend with a modern **Next.js 15 (App Router)** frontend, orchestrating frontier AI models including **Google Gemini (via Microsoft Semantic Kernel)**, **Whisper.cpp (offline STT)**, and **ElevenLabs TTS**.

---

## 📸 Screenshots

| Podcast Studio Workspace | Enterprise Admin Dashboard |
| :---: | :---: |
| ![Podcast Studio UI](assets/podcast-studio.png) | ![Admin Dashboard](assets/admin-dashboard.png) |

---

## 🚀 Key Features

- 📻 **Intelligent Podcast & Radio Scripting**:
  - Context-aware script generation with custom tone, audience persona, and length adaptation powered by Google Gemini via Microsoft Semantic Kernel.
  - Interactive multi-variant generation with fine-grained per-segment regeneration and bubble editing.
- 🗣️ **Neural Text-to-Speech (TTS) & Voice-Over**:
  - Seamless ElevenLabs integration delivering human-like voice synthesis with multi-speaker support, expressive tone adjustments, and accent variations.
- 🎵 **Smart Audio Mixing & Dynamic Ducking**:
  - Curated royalty-free music library categorized by mood (Chill, Sad, Epic, Lofi, Acoustic, Cinematic, Hopeful).
  - Automated dynamic audio ducking and volume normalization between speech vocal tracks and background music.
- 📝 **Offline Lyrics & Subtitle Extraction**:
  - Embedded local **Whisper.cpp** AI engine (ggml models) for on-premise speech recognition, song lyrics extraction, and synchronized `.srt` subtitle generation with zero external API costs.
- 🎬 **Automated Video Composition**:
  - Semantic stock footage matching via Pixabay API with automated video/audio timeline assembly and MP4 rendering.
- 🛡️ **Role-Based Access Control (RBAC) & Admin Suite**:
  - Comprehensive user management, tier-based access (Free, Premium, Admin), daily login quotas, and real-time user activity telemetry audit logs.
- 🌐 **Global Internationalization (i18n)**:
  - First-class support for 10 languages (English, Vietnamese, Chinese, Japanese, Korean, French, German, Spanish, Portuguese, Russian) using `next-intl`.

---

## 🛠️ Architecture & Tech Stack

### Backend Architecture (.NET API)
- **Framework**: ASP.NET Core Web API (.NET 10.0)
- **Data Persistence**: PostgreSQL via Supabase Connection Pooler with Entity Framework Core
- **AI Orchestration**: Microsoft Semantic Kernel & Google Gemini Chat Connector
- **Speech Recognition**: Whisper.cpp (Local offline `ggml-base` & `ggml-small` models)
- **Speech Synthesis**: ElevenLabs REST API Client
- **Stock Media Integration**: Pixabay Video API
- **Security & Auth**: JWT Bearer Tokens, BCrypt password hashing, Strict CORS policy
- **API Documentation**: OpenAPI / Scalar API Reference

### Frontend Architecture (Next.js Client)
- **Framework**: Next.js 15 (App Router), React 19
- **Type Safety**: TypeScript 5+ (Strict Mode)
- **Styling & Design System**: Tailwind CSS, Radix UI Primitives, Lucide Icons
- **Authentication**: NextAuth.js (supporting Google OAuth 2.0 & Credentials provider)
- **Internationalization**: `next-intl` with route middleware localization

---

## 📂 Project Structure

```text
├── Controllers/              # ASP.NET Core Web API Controllers
├── Data/                     # DbContext, EF Core configurations, and mappings
├── Migrations/               # Entity Framework Core database migrations
├── Models/                   # Domain entities, DTOs, and request/response models
├── Properties/               # launchSettings.json environment profiles
├── Services/                 # Core business services, AI orchestration, media pipelines
├── wwwroot/                  # Static assets (Curated music library, Whisper models)
├── assets/                   # Project screenshots and documentation assets
├── vibescript-web/           # Next.js Frontend application
│   ├── app/                  # Next.js App Router (internationalized pages & layouts)
│   ├── components/           # Modular UI components (Studio editor, Voice, Admin)
│   ├── hooks/                # Custom React hooks (Audio player, generator, session)
│   ├── lib/                  # NextAuth configuration and utility functions
│   ├── messages/             # i18n translation dictionaries (10 locales)
│   ├── ui/                   # Reusable atomic UI components
│   ├── .env.example          # Frontend environment template
│   └── package.json
├── appsettings.json          # Sanitized base configuration (safe for public repository)
├── appsettings.Development.json # Local development secrets (git-ignored)
└── README.md
```

---

## ⚙️ Getting Started (Local Setup)

### Prerequisites
- [.NET 10.0 SDK](https://dotnet.microsoft.com/)
- [Node.js](https://nodejs.org/) (v18.x or v20.x LTS) & npm
- PostgreSQL database instance (or a free [Supabase](https://supabase.com/) project)

---

### 1. Backend Setup (.NET)

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Adott301/farnese-ai.git
   cd farnese-ai
   ```

2. **Configure Environment Secrets**:
   Create or update `appsettings.Development.json` in the root folder:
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

3. **Apply Database Migrations**:
   ```bash
   dotnet ef database update
   ```

4. **Launch the Backend API**:
   ```bash
   dotnet run
   ```
   > The API will start at `http://localhost:5167`. Explore the interactive API documentation at `http://localhost:5167/scalar/v1`.

---

### 2. Frontend Setup (Next.js)

1. **Navigate to the web client directory**:
   ```bash
   cd vibescript-web
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   Update `.env.local` with your credentials:
   ```env
   GOOGLE_CLIENT_ID=your_google_client_id
   GOOGLE_CLIENT_SECRET=your_google_client_secret
   NEXTAUTH_SECRET=your_nextauth_secret
   NEXTAUTH_URL=http://localhost:3000
   NEXT_PUBLIC_API_URL=http://127.0.0.1:5167
   ```

4. **Start the Development Server**:
   ```bash
   npm run dev
   ```
   > Access the web application at `http://localhost:3000`.

---

## 🔒 Security & Best Practices

- **Zero-Secret Public Repo**: All live API keys, connection strings, and cryptographic secrets have been externalized to git-ignored configuration files (`appsettings.Development.json` and `.env.local`).
- **Fail-Fast Startup**: The application validates critical configurations upon startup and refuses to run with insecure fallback values.
- **Large File Handling**: Large offline machine learning models (`*.bin` >100MB) are automatically git-ignored and downloaded on-demand to maintain lightweight repository clones.

---

## 📄 License & Attribution

Distributed under an author-owned proprietary license. All rights reserved © 2026 Farnese.AI.
