namespace VibeScript.Api.Models;

public class RadioWarningItem
{
    public string Code { get; set; } = string.Empty;
    public Dictionary<string, string>? Params { get; set; }
    public string? Message { get; set; }
}

public class GenerateRadioScriptResponse
{
    public string RequestId { get; set; } = string.Empty;
    public bool CreditWaived { get; set; }
    public string Script { get; set; } = string.Empty;
    public string? SupportNote { get; set; }
    public List<string> Warnings { get; set; } = new();
    public List<RadioWarningItem> WarningCodes { get; set; } = new();
}