#pragma warning disable SKEXP0070

using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.SemanticKernel;
using Microsoft.SemanticKernel.Connectors.Google;
using VibeScript.Api.Data;
using VibeScript.Api.Services;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// Đảm bảo môi trường Development / Local tự động nạp cấu hình từ appsettings.Development.json
if (builder.Environment.IsDevelopment() || string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")))
{
    builder.Configuration.AddJsonFile("appsettings.Development.json", optional: true, reloadOnChange: true);
}

// ========================================================
// PHẦN 1: GIAI ĐOẠN BUILDER (Chỉ gọi builder.Services ở đây)
// ========================================================
builder.Services.AddControllers();
builder.Services.AddMemoryCache();

// 0. Cấu hình Database PostgreSQL (Supabase)
var rawConnectionString = builder.Configuration.GetConnectionString("DefaultConnection");
var connectionString = FormatConnectionString(rawConnectionString);

builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (!string.IsNullOrWhiteSpace(connectionString))
    {
        options.UseNpgsql(connectionString);
        options.ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));
    }
});

// 1. Thêm cấu hình CORS (Hỗ trợ linh hoạt mọi port phát triển localhost/127.0.0.1)
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
        {
            if (Uri.TryCreate(origin, UriKind.Absolute, out var uri))
            {
                return uri.Host == "localhost" || uri.Host == "127.0.0.1";
            }
            return false;
        })
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials();
    });
});

// 2. Cấu hình Authentication & JWT Bearer
var jwtSecretKey = builder.Configuration["Jwt:SecretKey"];
if (string.IsNullOrWhiteSpace(jwtSecretKey))
{
    throw new InvalidOperationException("JWT Secret Key is missing in environment variables or configuration.");
}
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "VibeScript";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "VibeScriptClient";

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtIssuer,
        ValidAudience = jwtAudience,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecretKey)),
        ClockSkew = TimeSpan.Zero,
        RoleClaimType = ClaimTypes.Role
    };
    options.Events = new JwtBearerEvents
    {
        OnAuthenticationFailed = ctx =>
        {
            var logger = ctx.HttpContext.RequestServices
                .GetRequiredService<ILoggerFactory>()
                .CreateLogger("JwtBearerAuth");
            logger.LogWarning(
                ctx.Exception,
                "JWT authentication failed for {Method} {Path}: {ErrorType} - {ErrorMessage}",
                ctx.Request.Method,
                ctx.Request.Path,
                ctx.Exception.GetType().Name,
                ctx.Exception.Message);
            return Task.CompletedTask;
        }
    };
});

builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});

builder.Services.AddOpenApi();

// 3. Cấu hình Semantic Kernel với Google Gemini
var geminiApiKey = builder.Configuration["Gemini:ApiKey"];
if (string.IsNullOrWhiteSpace(geminiApiKey))
{
    geminiApiKey = builder.Configuration["GoogleAI:ApiKey"];
}
if (string.IsNullOrWhiteSpace(geminiApiKey))
{
    throw new InvalidOperationException("Thiếu Gemini API Key. Hãy cấu hình Gemini:ApiKey hoặc GoogleAI:ApiKey trong user secrets/environment.");
}
var geminiModelId = builder.Configuration["Gemini:ModelId"]
    ?? builder.Configuration["GoogleAI:ModelId"];
if (string.IsNullOrWhiteSpace(geminiModelId) && !builder.Environment.IsDevelopment())
{
    throw new InvalidOperationException(
        "Thiếu cấu hình Gemini:ModelId (hoặc GoogleAI:ModelId). Không thể khởi động ngoài môi trường Development.");
}
var step1ModelId = builder.Configuration["Gemini:Step1ModelId"] ?? geminiModelId;
var step2ModelId = builder.Configuration["Gemini:Step2ModelId"] ?? geminiModelId;
if (string.IsNullOrWhiteSpace(geminiModelId)
    && (string.IsNullOrWhiteSpace(step1ModelId) || string.IsNullOrWhiteSpace(step2ModelId)))
{
    throw new InvalidOperationException("Thiếu cấu hình Gemini:ModelId (hoặc GoogleAI:ModelId).");
}
geminiModelId ??= step1ModelId!;
step1ModelId ??= geminiModelId;
step2ModelId ??= geminiModelId;

var geminiChatHttpClient = VibeScript.Api.Services.GeminiChatHttpClientFactory.Create(
    LoggerFactory.Create(b => b.AddConsole()).CreateLogger("GeminiChatHttp"));

var kernelBuilder = builder.Services.AddKernel();
kernelBuilder.AddGoogleAIGeminiChatCompletion(
    modelId: geminiModelId,
    apiKey: geminiApiKey,
    httpClient: geminiChatHttpClient);
kernelBuilder.AddGoogleAIGeminiChatCompletion(
    modelId: step1ModelId,
    apiKey: geminiApiKey,
    serviceId: "step1");
kernelBuilder.AddGoogleAIGeminiChatCompletion(
    modelId: step2ModelId,
    apiKey: geminiApiKey,
    serviceId: "step2");

// 4. Đăng ký các Service
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IEmailSender, SmtpEmailSender>();
builder.Services.AddScoped<IAdminService, AdminService>();
builder.Services.AddScoped<ICreditService, CreditService>();
builder.Services.AddSingleton<IPromptService, PromptService>();
builder.Services.AddScoped<ILyricsAnalysisService, LyricsAnalysisService>();
builder.Services.AddScoped<IVibeScriptService, VibeScriptService>();
builder.Services.AddScoped<IRadioScriptService, RadioScriptService>();
builder.Services.AddScoped<ITaskService, TaskService>();
builder.Services.AddScoped<IChatService, ChatService>();
builder.Services.AddHttpClient<IVoiceService, VoiceService>();
builder.Services.AddScoped<ILyricsExtractionService, LyricsExtractionService>();
builder.Services.AddScoped<IAudioMixingService, AudioMixingService>();
builder.Services.AddHttpClient<IVideoService, VideoService>();
builder.Services.AddHttpClient<ISubtitleService, SubtitleService>();
builder.Services.AddHttpClient<IStorageService, SupabaseStorageService>();

// ========================================================
// CHỐT BUILD: KHÔNG ĐƯỢC GỌI builder.Services DƯỚI DÒNG NÀY
// ========================================================
var app = builder.Build();

// ========================================================
// PHẦN 2: GIAI ĐOẠN APP (Chỉ gọi app. ở đây)
// ========================================================
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

// Kích hoạt CORS (Nên đặt trước HttpsRedirection và Controllers)
app.UseCors("AllowFrontend");

// Cho phép phục vụ static files từ wwwroot (nhạc, ảnh, audio)
app.UseStaticFiles();

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

// Xác thực & Phân quyền
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

// Helper chuyển đổi URI PostgreSQL (từ Supabase Dashboard) sang Connection String ADO.NET của Npgsql
static string? FormatConnectionString(string? input)
{
    if (string.IsNullOrWhiteSpace(input)) return input;

    if (input.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase) ||
        input.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase))
    {
        try
        {
            var uri = new Uri(input);
            var userInfo = uri.UserInfo.Split(':', 2);
            var username = userInfo.Length > 0 ? Uri.UnescapeDataString(userInfo[0]) : "";
            var password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "";
            var database = uri.AbsolutePath.TrimStart('/');
            var port = uri.Port > 0 ? uri.Port : 5432;

            return $"Host={uri.Host};Port={port};Database={database};Username={username};Password={password};SSL Mode=Require;Trust Server Certificate=true;";
        }
        catch
        {
            return input;
        }
    }

    return input;
}
