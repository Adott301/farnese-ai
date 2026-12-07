# VibeScript Pipeline Runner (`tools/pipeline-runner`)

Harness CLI nội bộ dùng để chạy kiểm thử đơn vị, audit offline và benchmark live cho pipeline Step 1 (`LyricsAnalysisService`) & Step 2 (`RadioScriptService`).

## Yêu cầu
- .NET 10 SDK
- `dotnet user-secrets` của `VibeScript.Api` (chỉ cần khi chạy các mode gọi Gemini live)

## Cách chạy

Từ thư mục gốc repo (`c:\Users\PC\VibeScript.Api`):

```powershell
dotnet run --project tools/pipeline-runner -- unit-checks
```

Hoặc từ `tools/pipeline-runner/`:

```powershell
dotnet run -- unit-checks
```

Các mode khác truyền qua tham số đầu tiên (ví dụ `--mode` hoặc tên mode như `round15-audit`, `round15-5a`, `round15-5b`, v.v.) và tùy chọn `--model <model-id>`.
