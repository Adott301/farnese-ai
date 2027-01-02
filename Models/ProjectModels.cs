namespace VibeScript.Api.Models;

public class CreateProjectRequest
{
    public string Title { get; set; } = string.Empty;
    public string Type { get; set; } = "radio"; // "radio" hoặc "lyric"
    public string Content { get; set; } = string.Empty;
}

public class UpdateProjectRequest
{
    public string Title { get; set; } = string.Empty;
    public string Type { get; set; } = "radio";
    public string Content { get; set; } = string.Empty;
}

public class ProjectDto
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

