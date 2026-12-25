using System.Net;
using System.Net.Mail;

namespace VibeScript.Api.Services;

public class SmtpEmailSender : IEmailSender
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<SmtpEmailSender> _logger;

    public SmtpEmailSender(IConfiguration configuration, ILogger<SmtpEmailSender> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    public async Task SendEmailAsync(
        string toEmail,
        string subject,
        string htmlBody,
        CancellationToken cancellationToken = default)
    {
        var host = _configuration["Email:Host"]
            ?? _configuration["Smtp:Host"]
            ?? "smtp.gmail.com";

        var portRaw = _configuration["Email:Port"] ?? _configuration["Smtp:Port"];
        var port = int.TryParse(portRaw, out var parsedPort) && parsedPort > 0 ? parsedPort : 587;

        var senderEmail = _configuration["Email:SenderEmail"]
            ?? _configuration["Smtp:SenderEmail"]
            ?? _configuration["Email:From"];

        var senderPassword = _configuration["Email:SenderPassword"]
            ?? _configuration["Smtp:SenderPassword"]
            ?? _configuration["Email:Password"];

        var senderName = _configuration["Email:SenderName"]
            ?? _configuration["Smtp:SenderName"]
            ?? "Farnese AI";

        if (string.IsNullOrWhiteSpace(senderEmail) || string.IsNullOrWhiteSpace(senderPassword))
        {
            _logger.LogWarning(
                "SMTP Email chưa được cấu hình đầy đủ (thiếu Email:SenderEmail hoặc Email:SenderPassword). Không thể gửi email tới {ToEmail}.",
                toEmail);
            throw new InvalidOperationException("Email SMTP chưa được cấu hình.");
        }

        using var message = new MailMessage
        {
            From = new MailAddress(senderEmail.Trim(), senderName.Trim()),
            Subject = subject,
            Body = htmlBody,
            IsBodyHtml = true,
        };
        message.To.Add(new MailAddress(toEmail.Trim()));

        using var client = new SmtpClient(host.Trim(), port)
        {
            EnableSsl = true,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            UseDefaultCredentials = false,
            Credentials = new NetworkCredential(senderEmail.Trim(), senderPassword.Trim()),
            Timeout = 15000,
        };

        cancellationToken.ThrowIfCancellationRequested();
        await client.SendMailAsync(message, cancellationToken);
        _logger.LogInformation("Đã gửi email '{Subject}' tới {ToEmail}", subject, toEmail);
    }
}
