namespace VibeScript.Api.Models;

public class ProjectTask
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = "Todo"; // Todo | InProgress | Done
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DueDate { get; set; }

    public User? User { get; set; }
}
