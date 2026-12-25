using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Http.Resilience;
using Polly;

namespace VibeScript.Api.Services;

/// <summary>
/// Tạo HttpClient dành riêng cho ChatAgent (Gemini) với:
/// 1) Polly Exponential Backoff Retry (tối đa 3 lần) cho lỗi 503 / 429 / lỗi mạng tạm thời.
/// 2) Giữ lại thoughtSignature từ response Gemini để tránh lỗi 400 Bad Request khi gọi Tool trên Gemini 2.5/3.x.
/// 3) Log chi tiết response body khi Gemini trả về 4xx/5xx để dễ chẩn đoán.
/// </summary>
public static class GeminiChatHttpClientFactory
{
    public static HttpClient Create(ILogger logger)
    {
        var socketsHandler = new SocketsHttpHandler
        {
            PooledConnectionLifetime = TimeSpan.FromMinutes(2)
        };

        var retryPipeline = new ResiliencePipelineBuilder<HttpResponseMessage>()
            .AddRetry(new HttpRetryStrategyOptions
            {
                MaxRetryAttempts = 3,
                BackoffType = DelayBackoffType.Exponential,
                Delay = TimeSpan.FromSeconds(2),
                UseJitter = true,
                ShouldHandle = args => ValueTask.FromResult(
                    args.Outcome.Exception is HttpRequestException
                    || (args.Outcome.Result != null &&
                        (args.Outcome.Result.StatusCode == HttpStatusCode.ServiceUnavailable
                         || args.Outcome.Result.StatusCode == HttpStatusCode.TooManyRequests))),
                OnRetry = args =>
                {
                    var status = args.Outcome.Result != null
                        ? ((int)args.Outcome.Result.StatusCode).ToString()
                        : args.Outcome.Exception?.GetType().Name ?? "Unknown";
                    logger.LogWarning(
                        "Gemini ChatAgent gặp lỗi {Status}. Polly thử lại lần {Attempt}/3 sau {DelayMs}ms.",
                        status,
                        args.AttemptNumber + 1,
                        (int)args.RetryDelay.TotalMilliseconds);
                    return ValueTask.CompletedTask;
                }
            })
            .Build();

        var resilienceHandler = new ResilienceHandler(retryPipeline)
        {
            InnerHandler = socketsHandler
        };

        var toolSignatureHandler = new GeminiThoughtSignatureAndLoggingHandler(logger)
        {
            InnerHandler = resilienceHandler
        };

        return new HttpClient(toolSignatureHandler)
        {
            Timeout = TimeSpan.FromSeconds(90)
        };
    }
}

internal sealed class GeminiThoughtSignatureAndLoggingHandler : DelegatingHandler
{
    private readonly ILogger _logger;
    private readonly ConcurrentDictionary<string, string> _thoughtSignatures = new();

    public GeminiThoughtSignatureAndLoggingHandler(ILogger logger)
    {
        _logger = logger;
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        if (request.Content != null && _thoughtSignatures.Count > 0)
        {
            var rawBody = await request.Content.ReadAsStringAsync(cancellationToken);
            var patched = TryInjectThoughtSignatures(rawBody);
            if (!ReferenceEquals(patched, rawBody))
            {
                var mediaType = request.Content.Headers.ContentType?.MediaType ?? "application/json";
                request.Content = new StringContent(patched, Encoding.UTF8, mediaType);
            }
        }

        var response = await base.SendAsync(request, cancellationToken);
        var contentType = response.Content.Headers.ContentType?.MediaType;

        if (contentType != null && contentType.Contains("json", StringComparison.OrdinalIgnoreCase))
        {
            var respBody = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "Gemini ChatAgent HTTP {StatusCode}: {ResponseBody}",
                    (int)response.StatusCode,
                    respBody.Length > 1500 ? respBody[..1500] : respBody);
            }
            else
            {
                CaptureThoughtSignatures(respBody);
            }

            var newContent = new StringContent(respBody, Encoding.UTF8, contentType);
            response.Content = newContent;
        }

        return response;
    }

    private void CaptureThoughtSignatures(string respBody)
    {
        try
        {
            var root = JsonNode.Parse(respBody);
            var candidates = root?["candidates"] as JsonArray;
            if (candidates == null) return;

            foreach (var candidate in candidates)
            {
                var parts = candidate?["content"]?["parts"] as JsonArray;
                if (parts == null) continue;

                foreach (var part in parts)
                {
                    if (part is not JsonObject partObj) continue;
                    var fc = partObj["functionCall"] as JsonObject;
                    var sig = (partObj["thoughtSignature"] ?? partObj["thought_signature"])?.GetValue<string>();
                    if (fc != null && !string.IsNullOrEmpty(sig))
                    {
                        var key = BuildCallKey(fc);
                        _thoughtSignatures[key] = sig;
                    }
                }
            }
        }
        catch (JsonException)
        {
            // ignore non-standard response
        }
    }

    private string TryInjectThoughtSignatures(string rawBody)
    {
        try
        {
            var root = JsonNode.Parse(rawBody);
            var contents = root?["contents"] as JsonArray;
            if (contents == null) return rawBody;

            var modified = false;
            foreach (var content in contents)
            {
                var parts = content?["parts"] as JsonArray;
                if (parts == null) continue;

                foreach (var part in parts)
                {
                    if (part is not JsonObject partObj) continue;
                    var fc = partObj["functionCall"] as JsonObject;
                    if (fc == null) continue;
                    if (partObj["thoughtSignature"] != null || partObj["thought_signature"] != null) continue;

                    var key = BuildCallKey(fc);
                    if (_thoughtSignatures.TryGetValue(key, out var sig))
                    {
                        partObj["thoughtSignature"] = sig;
                        modified = true;
                    }
                }
            }

            return modified && root != null ? root.ToJsonString() : rawBody;
        }
        catch (JsonException)
        {
            return rawBody;
        }
    }

    private static string BuildCallKey(JsonObject fc)
    {
        var name = fc["name"]?.GetValue<string>() ?? string.Empty;
        var args = fc["args"]?.ToJsonString() ?? "{}";
        return $"{name}:{args}";
    }
}
