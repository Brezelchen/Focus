using Focus.Application.Common;
using Focus.Application.Lists;
using Focus.Application.Tasks;
using Microsoft.EntityFrameworkCore;

namespace Focus.UnitTests;

public sealed class ListTests : IDisposable
{
    private readonly TestApp _app = new();
    private DateOnly Today => _app.Clock.Today;

    public void Dispose() => _app.Dispose();

    private Task<TaskDto> Add(string text, int? listId, DateOnly? date = null) =>
        _app.Tasks.QuickAddAsync(new QuickAddRequest(text, date, listId));

    [Fact]
    public async Task Creating_lists_validates_names_and_keeps_the_order()
    {
        var groceries = await _app.Lists.CreateAsync(new SaveListRequest("Groceries", "🛒"));
        var books = await _app.Lists.CreateAsync(new SaveListRequest("  Books  "));

        Assert.Equal(("🛒", true), (groceries.Icon, groceries.ShowInBacklog));
        Assert.Equal(("Books", "📋"), (books.Name, books.Icon));
        Assert.Equal(["Groceries", "Books"], (await _app.Lists.GetAllAsync()).Select(l => l.Name));

        await Assert.ThrowsAsync<ValidationException>(() => _app.Lists.CreateAsync(new SaveListRequest("groceries")));
        await Assert.ThrowsAsync<ValidationException>(() => _app.Lists.CreateAsync(new SaveListRequest(" ")));
        await Assert.ThrowsAsync<ValidationException>(() => _app.Lists.UpdateAsync(books.Id, new SaveListRequest("Groceries")));

        await _app.Lists.ReorderAsync(new ReorderListsRequest([books.Id, groceries.Id]));
        Assert.Equal(["Books", "Groceries"], (await _app.Lists.GetAllAsync()).Select(l => l.Name));
    }

    [Fact]
    public async Task Names_with_umlauts_are_matched_ignoring_case()
    {
        await _app.Lists.CreateAsync(new SaveListRequest("Ärzte"));
        await Assert.ThrowsAsync<ValidationException>(() => _app.Lists.CreateAsync(new SaveListRequest("ärzte")));
        await Assert.ThrowsAsync<ValidationException>(() => _app.Lists.CreateAsync(new SaveListRequest("ÄRZTE")));

        // SQLite's lower() leaves Ü alone; a second "#Übung" used to try to insert the tag again and fail.
        var first = await Add("Vokabeln #Übung", null);
        var second = await Add("Grammatik #übung", null);
        Assert.NotNull(first.Tag);
        Assert.Equal(first.Tag!.Id, second.Tag!.Id);
        Assert.Single(await _app.Tags.GetAllAsync());
        await Assert.ThrowsAsync<ValidationException>(() => _app.Tags.CreateAsync(new Focus.Application.Tags.SaveTagRequest("ÜBUNG")));
    }

    [Fact]
    public async Task Tasks_of_a_list_show_on_its_page_and_in_the_backlog_unless_hidden()
    {
        var groceries = await _app.Lists.CreateAsync(new SaveListRequest("Groceries"));
        var books = await _app.Lists.CreateAsync(new SaveListRequest("Books", ShowInBacklog: false));
        await Add("Milk", groceries.Id);
        await Add("Dune", books.Id);
        await Add("Plain backlog task", null);
        await Add("Eggs", groceries.Id, Today);

        Assert.Equal(["Milk", "Plain backlog task"], (await _app.Tasks.GetBacklogAsync(null, null)).Select(t => t.Title));

        var page = await _app.Lists.GetAsync(groceries.Id);
        Assert.Equal(["Milk", "Eggs"], page.Open.Select(t => t.Title)); // unplanned first, then planned
        Assert.Equal(2, page.List.OpenCount);
        Assert.Equal("Groceries", page.Open[0].List?.Name);

        Assert.Equal(["Dune"], (await _app.Lists.GetAsync(books.Id)).Open.Select(t => t.Title));

        // Showing the list in the backlog again brings its tasks back.
        await _app.Lists.UpdateAsync(books.Id, new SaveListRequest("Books", ShowInBacklog: true));
        Assert.Contains(await _app.Tasks.GetBacklogAsync(null, null), t => t.Title == "Dune");
    }

    [Fact]
    public async Task Completing_a_list_task_keeps_it_in_the_list_as_done()
    {
        var groceries = await _app.Lists.CreateAsync(new SaveListRequest("Groceries"));
        var milk = await Add("Milk", groceries.Id);
        await _app.Tasks.CompleteAsync(milk.Id);

        var page = await _app.Lists.GetAsync(groceries.Id);
        Assert.Empty(page.Open);
        Assert.Equal("Milk", Assert.Single(page.Done).Title);
        Assert.Equal(0, page.List.OpenCount);
    }

    [Fact]
    public async Task Editing_a_task_moves_it_between_lists()
    {
        var groceries = await _app.Lists.CreateAsync(new SaveListRequest("Groceries"));
        var task = await Add("Milk", null);

        var moved = await _app.Tasks.UpdateAsync(task.Id, new UpdateTaskRequest("Milk", null, null, default, null, ListId: groceries.Id));
        Assert.Equal(groceries.Id, moved.List?.Id);

        var back = await _app.Tasks.UpdateAsync(task.Id, new UpdateTaskRequest("Milk", null, null, default, null));
        Assert.Null(back.List);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            _app.Tasks.UpdateAsync(task.Id, new UpdateTaskRequest("Milk", null, null, default, null, ListId: 999)));
    }

    [Fact]
    public async Task Reordering_inside_a_hidden_list_counts_only_its_tasks()
    {
        var books = await _app.Lists.CreateAsync(new SaveListRequest("Books", ShowInBacklog: false));
        await Add("Backlog A", null);
        var dune = await Add("Dune", books.Id);
        await Add("Backlog B", null);
        var emma = await Add("Emma", books.Id, Today);

        // Back from today to the top of the list's page.
        await _app.Tasks.MoveAsync(emma.Id, new MoveTaskRequest(null, 0));

        Assert.Equal(["Emma", "Dune"], (await _app.Lists.GetAsync(books.Id)).Open.Select(t => t.Title));
        Assert.Equal(["Backlog A", "Backlog B"], (await _app.Tasks.GetBacklogAsync(null, null)).Select(t => t.Title));
        Assert.Equal(dune.Id, (await _app.Lists.GetAsync(books.Id)).Open[1].Id);
    }

    [Fact]
    public async Task Deleting_a_list_keeps_its_tasks_unless_asked()
    {
        var groceries = await _app.Lists.CreateAsync(new SaveListRequest("Groceries", ShowInBacklog: false));
        await Add("Milk", groceries.Id);
        await _app.Lists.DeleteAsync(groceries.Id, deleteOpenTasks: false);

        var milk = Assert.Single(await _app.Tasks.GetBacklogAsync(null, null));
        Assert.Null(milk.List);
        Assert.Empty(await _app.Lists.GetAllAsync());

        var books = await _app.Lists.CreateAsync(new SaveListRequest("Books"));
        await Add("Dune", books.Id);
        var read = await Add("Emma", books.Id);
        await _app.Tasks.CompleteAsync(read.Id);
        await _app.Lists.DeleteAsync(books.Id, deleteOpenTasks: true);

        Assert.DoesNotContain(await _app.Db.Tasks.Select(t => t.Title).ToListAsync(), t => t == "Dune");
        Assert.Null((await _app.Tasks.GetAsync(read.Id)).List); // done tasks stay for the history
    }

    [Fact]
    public async Task Lists_are_private()
    {
        var alice = _app.User.UserId!.Value;
        var list = await _app.Lists.CreateAsync(new SaveListRequest("Alice's list"));

        _app.Db.ChangeTracker.Clear();
        _app.User.UserId = _app.AddUser("Bob");

        Assert.Empty(await _app.Lists.GetAllAsync());
        await Assert.ThrowsAsync<NotFoundException>(() => _app.Lists.GetAsync(list.Id));
        await Assert.ThrowsAsync<NotFoundException>(() => _app.Lists.DeleteAsync(list.Id, false));
        await Assert.ThrowsAsync<NotFoundException>(() => Add("Sneaky", list.Id));
        await _app.Lists.CreateAsync(new SaveListRequest("Alice's list")); // same name is fine for someone else

        _app.Db.ChangeTracker.Clear();
        _app.User.UserId = alice;
        Assert.Single(await _app.Lists.GetAllAsync());
    }
}
