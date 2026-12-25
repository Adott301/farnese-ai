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
    public string? Description { get; set; }
    public string? Gender { get; set; }
    public string? PreviewUrl { get; set; }
    public bool IsPremium { get; set; }
}
