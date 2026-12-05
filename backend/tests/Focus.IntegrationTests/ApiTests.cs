using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Focus.IntegrationTests;

public class FocusApiFactory : WebApplicationFactory<Program>
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"focus-test-{Guid.NewGuid():N}.db");
    private readonly string _keysPath = Path.Combine(Path.GetTempPath(), $"focus-test-keys-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder) => builder
        .UseSetting("ConnectionStrings:Focus", $"Data Source={_dbPath};Pooling=False")
        .UseSetting("DataProtection:KeysPath", _keysPath)
        .UseSetting("Authentication:AttemptsPerMinute", "1000");

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try
        {
            File.Delete(_dbPath);
            Directory.Delete(_keysPath, recursive: true);
        }
        catch (IOException) { /* best effort */ }
    }
}

public sealed class ApiTests(FocusApiFactory factory) : IClassFixture<FocusApiFactory>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private sealed record TagDto(int Id, string Name, string Color);
    private sealed record TaskDto(int Id, string Title, string Status, DateOnly? PlannedDate, int? EstimateMinutes, string Priority, TagDto? Tag, DateTime CreatedAt);
    private sealed record DayDto(DateOnly Date, List<TaskDto> Tasks, int Planned, int Done);

    private sealed record ListRef(int Id, string Name, string Icon);
    private sealed record ListDto(int Id, string Name, string Icon, bool ShowInBacklog, int OpenCount);
    private sealed record ListTask(int Id, string Title, ListRef? List);
    private sealed record ListDetail(ListDto List, List<ListTask> Open, List<ListTask> Done);

    [Fact]
    public async Task Custom_lists_round_trip()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var client = await Client(today.ToString("yyyy-MM-dd"));

        var created = await client.PostAsJsonAsync("/api/lists", new { name = "Books", icon = "📚", showInBacklog = false });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var list = (await created.Content.ReadFromJsonAsync<ListDto>(Json))!;

        (await client.PostAsJsonAsync("/api/tasks/quick", new { text = "Dune", listId = list.Id })).EnsureSuccessStatusCode();
        Assert.Empty((await client.GetFromJsonAsync<List<ListTask>>("/api/tasks", Json))!); // hidden from the backlog

        var detail = (await client.GetFromJsonAsync<ListDetail>($"/api/lists/{list.Id}", Json))!;
        Assert.Equal("Dune", Assert.Single(detail.Open).Title);
        Assert.Equal(("Books", 1), (detail.List.Name, detail.List.OpenCount));

        var deleted = await client.DeleteAsync($"/api/lists/{list.Id}?deleteTasks=false");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        var backlog = (await client.GetFromJsonAsync<List<ListTask>>("/api/tasks", Json))!;
        Assert.Null(Assert.Single(backlog).List);
    }
    /// <summary>A client signed in as a brand-new user (the client keeps the auth cookie).</summary>
    private async Task<HttpClient> Client(string localDate)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Local-Date", localDate);
        var registered = await client.PostAsJsonAsync("/api/auth/register", new { email = $"{Guid.NewGuid():N}@example.com", password = "correct horse" });
        registered.EnsureSuccessStatusCode();
        return client;
    }

    [Fact]
    public async Task Plan_complete_and_read_a_day()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var client = await Client(today.ToString("yyyy-MM-dd"));

        var created = await client.PostAsJsonAsync("/api/tasks/quick", new { text = "Write report #work ~45m !high" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var task = (await created.Content.ReadFromJsonAsync<TaskDto>(Json))!;
        Assert.Equal("Write report", task.Title);
        Assert.Equal("work", task.Tag?.Name);
        Assert.Equal("high", task.Priority);
        Assert.Equal(DateTimeKind.Utc, task.CreatedAt.Kind);

        var moved = await client.PostAsJsonAsync($"/api/tasks/{task.Id}/move", new { date = today, index = 0 });
        moved.EnsureSuccessStatusCode();
        (await client.PostAsync($"/api/tasks/{task.Id}/complete", null)).EnsureSuccessStatusCode();

        var day = await client.GetFromJsonAsync<DayDto>($"/api/days/{today:yyyy-MM-dd}", Json);
        Assert.Contains(day!.Tasks, t => t.Id == task.Id && t.Status == "done");
        Assert.True(day.Done >= 1);
    }

    private sealed record SubtaskDto(int Id, string Title, bool IsDone);
    private sealed record TaskWithChecklist(int Id, List<SubtaskDto> Subtasks);
    private sealed record NoteDto(DateOnly Date, string? Mood, string? Reflection);

    [Fact]
    public async Task Checklist_and_reflection_endpoints()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var client = await Client(today.ToString("yyyy-MM-dd"));

        var created = await client.PostAsJsonAsync("/api/tasks", new { title = "Pack", subtasks = new[] { "Passport" } });
        var task = (await created.Content.ReadFromJsonAsync<TaskWithChecklist>(Json))!;
        Assert.Single(task.Subtasks);

        var added = await client.PostAsJsonAsync($"/api/tasks/{task.Id}/subtasks", new { title = "Charger" });
        task = (await added.Content.ReadFromJsonAsync<TaskWithChecklist>(Json))!;
        Assert.Equal(["Passport", "Charger"], task.Subtasks.Select(s => s.Title));

        var ticked = await client.PatchAsJsonAsync($"/api/tasks/{task.Id}/subtasks/{task.Subtasks[0].Id}", new { isDone = true });
        task = (await ticked.Content.ReadFromJsonAsync<TaskWithChecklist>(Json))!;
        Assert.True(task.Subtasks[0].IsDone);

        var note = await client.PutAsJsonAsync($"/api/days/{today:yyyy-MM-dd}/note", new { mood = "great", reflection = "Good day" });
        note.EnsureSuccessStatusCode();
        Assert.Equal("great", (await note.Content.ReadFromJsonAsync<NoteDto>(Json))!.Mood);
        var cleared = await client.PutAsJsonAsync($"/api/days/{today:yyyy-MM-dd}/note", new { mood = (string?)null, reflection = "" });
        Assert.Equal(HttpStatusCode.NoContent, cleared.StatusCode);
    }

    private sealed record RepeatDto(string Frequency, int Interval, List<string> Weekdays, int? MonthDay, DateOnly StartDate);
    private sealed record RepeatingTask(int Id, int? TemplateId, RepeatDto? Repeat);

    [Fact]
    public async Task Repeat_endpoint_sets_and_clears_a_rule()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var client = await Client(today.ToString("yyyy-MM-dd"));
        var task = (await (await client.PostAsJsonAsync("/api/tasks", new { title = "Plan week" })).Content.ReadFromJsonAsync<RepeatingTask>(Json))!;

        var set = await client.PutAsJsonAsync($"/api/tasks/{task.Id}/repeat",
            new { repeat = new { frequency = "weekly", interval = 1, weekdays = new[] { "monday", "friday" } } });
        set.EnsureSuccessStatusCode();
        var repeating = (await set.Content.ReadFromJsonAsync<RepeatingTask>(Json))!;
        Assert.NotNull(repeating.TemplateId);
        Assert.Equal("weekly", repeating.Repeat?.Frequency);
        Assert.Equal(["monday", "friday"], repeating.Repeat?.Weekdays);

        var cleared = await client.PutAsJsonAsync($"/api/tasks/{task.Id}/repeat", new { repeat = (object?)null });
        Assert.Null((await cleared.Content.ReadFromJsonAsync<RepeatingTask>(Json))!.Repeat);
    }

    private sealed record HabitDto(int Id, string Title, DateOnly? Month, int? Target, string? Unit, string Kind, RepeatDto Repeat);
    private sealed record HabitDayItem(HabitDto Habit, int Count, bool Skipped, bool Done);
    private sealed record HabitDay(DateOnly Date, List<HabitDayItem> Items, int Due, int Done);
    private sealed record HabitCell(DateOnly Date, string State, int Count);
    private sealed record HabitRow(HabitDto Habit, List<HabitCell> Cells, int CurrentStreak);
    private sealed record HabitMonth(DateOnly Month, List<HabitRow> Rows);

    [Fact]
    public async Task Habit_endpoints_round_trip()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var client = await Client(today.ToString("yyyy-MM-dd"));

        var created = await client.PostAsJsonAsync("/api/habits", new { title = "Water", target = 8, unit = "glasses" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var habit = (await created.Content.ReadFromJsonAsync<HabitDto>(Json))!;
        Assert.Equal(("daily", "build"), (habit.Repeat.Frequency, habit.Kind));

        var checkedIn = await client.PutAsJsonAsync($"/api/habits/{habit.Id}/check-ins/{today:yyyy-MM-dd}", new { count = 8 });
        checkedIn.EnsureSuccessStatusCode();
        Assert.True((await checkedIn.Content.ReadFromJsonAsync<HabitDayItem>(Json))!.Done);

        var day = await client.GetFromJsonAsync<HabitDay>($"/api/habits/day/{today:yyyy-MM-dd}", Json);
        Assert.Equal((1, 1), (day!.Due, day.Done));

        var month = await client.GetFromJsonAsync<HabitMonth>($"/api/habits/month/{today:yyyy-MM}", Json);
        var row = Assert.Single(month!.Rows);
        Assert.Equal("done", row.Cells[today.Day - 1].State);
        Assert.Equal(1, row.CurrentStreak);

        var badMonth = await client.GetAsync("/api/habits/month/december");
        Assert.Equal(HttpStatusCode.BadRequest, badMonth.StatusCode);
        var future = await client.PutAsJsonAsync($"/api/habits/{habit.Id}/check-ins/{today.AddDays(1):yyyy-MM-dd}", new { count = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, future.StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/habits/{habit.Id}")).StatusCode);
    }

    [Fact]
    public async Task Errors_are_problem_details()
    {
        var client = await Client(DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd"));

        var invalid = await client.PostAsJsonAsync("/api/tasks/quick", new { text = "   " });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Equal("application/problem+json", invalid.Content.Headers.ContentType?.MediaType);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/tasks/999999")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/does-not-exist")).StatusCode);
    }
}
