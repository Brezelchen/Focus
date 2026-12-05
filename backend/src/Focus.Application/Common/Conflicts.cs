using Microsoft.EntityFrameworkCore;

namespace Focus.Application.Common;

internal static class Conflicts
{
    /// <summary>
    /// Runs a read-then-insert write, and runs it once more if the insert lost a race against the same
    /// write (a double tap): the second run finds the row the first request added and updates it.
    /// </summary>
    public static async Task<T> RetryOnceAsync<T>(Func<Task<T>> write)
    {
        try
        {
            return await write();
        }
        catch (DbUpdateException ex) when (ex.Entries.Any(e => e.State == EntityState.Added))
        {
            foreach (var entry in ex.Entries) entry.State = EntityState.Detached;
            return await write();
        }
    }
}
