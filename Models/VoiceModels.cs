namespace VibeScript.Api.Models;

public class SynthesizeVoiceRequest
{
    public string Text { get; set; } = string.Empty;
    public string VoiceId { get; set; } = string.Empty;
}

public class VoiceOption
{
    public string VoiceId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsPremium { get; set; }
}