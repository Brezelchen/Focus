using Focus.Application.Abstractions;
using Focus.Application.Common;
using Focus.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Focus.Application.Lists;

/// <param name="ShowInBacklog">Whether the list's unplanned tasks also show in the backlog.</param>
/// <param name="OpenCount">Open tasks in the list (planned for a day or not).</param>
public sealed record ListDto(int Id, string Name, string Icon, bool ShowInBacklog, int SortOrder, int OpenCount);

/// <param name="Open">Open tasks: unplanned ones in manual order, then the ones planned for a day, by date.</param>
/// <param name="Done">The most recently completed tasks.</param>
public sealed record ListDetailDto(ListDto List, IReadOnlyList<TaskDto> Open, IReadOnlyList<TaskDto> Done);

public sealed record SaveListRequest(string Name, string? Icon = null, bool ShowInBacklog = true);

public sealed record ReorderListsRequest(IReadOnlyList<int> Ids);

/// <summary>Custom lists ("Groceries", "Books to read") that tasks can belong to.</summary>
public sealed class ListService(IFocusDbContext db, IClock clock)
{
    public const int MaxLists = 50;
    private const int DoneShown = 20;

    public async Task<IReadOnlyList<ListDto>> GetAllAsync(CancellationToken ct = default) =>
        await db.Lists.AsNoTracking()
            .OrderBy(l => l.SortOrder).ThenBy(l => l.Id)
            .Select(l => new ListDto(l.Id, l.Name, l.Icon, l.ShowInBacklog, l.SortOrder,
                db.Tasks.Count(t => t.ListId == l.Id && t.Status == TaskItemStatus.Open)))
            .ToListAsync(ct);

    public async Task<ListDetailDto> GetAsync(int id, CancellationToken ct = default)
    {
        var list = await DtoAsync(id, ct);
        var open = await db.Tasks.AsNoTracking()
            .Where(t => t.ListId == id && t.Status == TaskItemStatus.Open)
            .OrderBy(t => t.PlannedDate != null).ThenBy(t => t.PlannedDate).ThenBy(t => t.SortOrder).ThenBy(t => t.Id)
            .Select(Projections.Task)
            .ToListAsync(ct);
        var done = await db.Tasks.AsNoTracking()
            .Where(t => t.ListId == id && t.Status == TaskItemStatus.Done)
            .OrderByDescending(t => t.CompletedAt)
            .Take(DoneShown)
            .Select(Projections.Task)
            .ToListAsync(ct);
        return new ListDetailDto(list, open, done);
    }

    public async Task<ListDto> CreateAsync(SaveListRequest request, CancellationToken ct = default)
    {
        if (await db.Lists.CountAsync(ct) >= MaxLists) throw new ValidationException($"You can have at most {MaxLists} lists.");
        var list = new TaskList
        {
            Name = await UniqueNameAsync(request.Name, null, ct),
            Icon = Icon(request.Icon),
            ShowInBacklog = request.ShowInBacklog,
            SortOrder = (await db.Lists.MaxAsync(l => (int?)l.SortOrder, ct) ?? -1) + 1,
            CreatedAt = clock.UtcNow,
        };
        db.Lists.Add(list);
        await db.SaveChangesAsync(ct);
        return await DtoAsync(list.Id, ct);
    }

    public async Task<ListDto> UpdateAsync(int id, SaveListRequest request, CancellationToken ct = default)
    {
        var list = await db.Lists.FindAsync([id], ct) ?? throw new NotFoundException("List", id);
        list.Name = await UniqueNameAsync(request.Name, id, ct);
        list.Icon = Icon(request.Icon);
        list.ShowInBacklog = request.ShowInBacklog;
        await db.SaveChangesAsync(ct);
        return await DtoAsync(id, ct);
    }

    /// <summary>
    /// Deletes a list. Its tasks stay and fall back to the plain backlog, unless <paramref name="deleteOpenTasks"/>
    /// is set: then its open tasks are deleted too. Done tasks always stay, so the history and stats keep them.
    /// </summary>
    public async Task DeleteAsync(int id, bool deleteOpenTasks, CancellationToken ct = default)
    {
        var list = await db.Lists.FindAsync([id], ct) ?? throw new NotFoundException("List", id);
        var tasks = await db.Tasks.Where(t => t.ListId == id).ToListAsync(ct);
        foreach (var task in tasks)
        {
            if (deleteOpenTasks && task.Status == TaskItemStatus.Open) db.Tasks.Remove(task);
            else task.ListId = null;
        }
        db.Lists.Remove(list);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Sets the sidebar order. Lists not named keep their place after the named ones.</summary>
    public async Task ReorderAsync(ReorderListsRequest request, CancellationToken ct = default)
    {
        var lists = await db.Lists.OrderBy(l => l.SortOrder).ThenBy(l => l.Id).ToListAsync(ct);
        var position = request.Ids.Select((id, i) => (id, i)).GroupBy(x => x.id).ToDictionary(g => g.Key, g => g.First().i);
        var ordered = lists.OrderBy(l => position.TryGetValue(l.Id, out var i) ? i : int.MaxValue).ToList();
        for (var i = 0; i < ordered.Count; i++) ordered[i].SortOrder = i;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Validates that an optional list id refers to an existing list.</summary>
    public async Task<int?> EnsureExistsAsync(int? id, CancellationToken ct = default)
    {
        if (id is null) return null;
        if (!await db.Lists.AnyAsync(l => l.Id == id, ct)) throw new NotFoundException("List", id);
        return id;
    }

    private async Task<ListDto> DtoAsync(int id, CancellationToken ct) =>
        await db.Lists.AsNoTracking().Where(l => l.Id == id)
            .Select(l => new ListDto(l.Id, l.Name, l.Icon, l.ShowInBacklog, l.SortOrder,
                db.Tasks.Count(t => t.ListId == l.Id && t.Status == TaskItemStatus.Open)))
            .FirstOrDefaultAsync(ct)
        ?? throw new NotFoundException("List", id);

    private async Task<string> UniqueNameAsync(string? name, int? id, CancellationToken ct)
    {
        var trimmed = name?.Trim();
        if (string.IsNullOrEmpty(trimmed)) throw new ValidationException("A list needs a name.");
        if (trimmed.Length > TaskList.NameMaxLength)
            throw new ValidationException($"A list name can be at most {TaskList.NameMaxLength} characters.");
        // Compared here, not in SQL: SQLite's lower() only folds A–Z, so "Ärzte" and "ärzte" wouldn't match there.
        var names = await db.Lists.Where(l => l.Id != id).Select(l => l.Name).ToListAsync(ct);
        if (names.Any(n => string.Equals(n, trimmed, StringComparison.OrdinalIgnoreCase)))
            throw new ValidationException($"You already have a list named '{trimmed}'.");
        return trimmed;
    }

    private static string Icon(string? icon)
    {
        var trimmed = icon?.Trim();
        if (string.IsNullOrEmpty(trimmed)) return "📋";
        if (trimmed.Length > 16) throw new ValidationException("The icon must be a single emoji.");
        return trimmed;
    }
}
