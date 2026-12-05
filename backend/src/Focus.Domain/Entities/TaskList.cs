namespace Focus.Domain.Entities;

/// <summary>
/// A user-made list such as "Groceries" or "Books to read". A task belongs to at most one list; that's where it
/// lives while it isn't planned for a day. It can still be planned for a day like any other task.
/// </summary>
public class TaskList : IUserOwned
{
    public const int NameMaxLength = 40;

    public int? UserId { get; set; }
    public int Id { get; set; }
    public required string Name { get; set; }
    public string Icon { get; set; } = "📋";

    /// <summary>Whether the list's unplanned tasks also show in the backlog (otherwise only on the list's page).</summary>
    public bool ShowInBacklog { get; set; } = true;

    /// <summary>Order in the sidebar.</summary>
    public int SortOrder { get; set; }

    public DateTime CreatedAt { get; set; }
}
