using Focus.Application.Lists;

namespace Focus.Api.Endpoints;

public static class ListEndpoints
{
    public static RouteGroupBuilder MapListEndpoints(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("/lists").WithTags("Lists");
        g.MapGet("/", (ListService s, CancellationToken ct) => s.GetAllAsync(ct))
            .WithSummary("Custom lists in sidebar order, with their open task counts");
        g.MapGet("/{id:int}", (int id, ListService s, CancellationToken ct) => s.GetAsync(id, ct))
            .WithSummary("A list with its open tasks and the most recently completed ones");
        g.MapPost("/", async (SaveListRequest r, ListService s, CancellationToken ct) =>
        {
            var list = await s.CreateAsync(r, ct);
            return Results.Created($"/api/lists/{list.Id}", list);
        });
        g.MapPut("/{id:int}", (int id, SaveListRequest r, ListService s, CancellationToken ct) => s.UpdateAsync(id, r, ct));
        g.MapPut("/order", async (ReorderListsRequest r, ListService s, CancellationToken ct) =>
        {
            await s.ReorderAsync(r, ct);
            return Results.NoContent();
        }).WithSummary("Set the sidebar order of the lists");
        g.MapDelete("/{id:int}", async (int id, bool? deleteTasks, ListService s, CancellationToken ct) =>
        {
            await s.DeleteAsync(id, deleteTasks == true, ct);
            return Results.NoContent();
        }).WithSummary("Delete a list. Its tasks move to the backlog, or with ?deleteTasks=true its open tasks are deleted");
        return api;
    }
}
