using Focus.Application.Abstractions;
using Focus.Application.Common;
using Focus.Application.Days;
using Focus.Application.Habits;
using Focus.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Focus.Application.Stats;

/// <param name="Mood">Mood from the end-of-day reflection, if any.</param>
/// <param name="Reflection">The reflection's one-line note, if any.</param>
/// <param name="HabitsDue">Habits scheduled (and not skipped) that day. Habits never count towards Planned/Done.</param>
public sealed record DayStat(
    DateOnly Date, int Planned, int Done, int FocusMinutes, Mood? Mood = null, string? Reflection = null, int HabitsDue = 0, int HabitsDone = 0);

/// <param name="HabitRate">Habits done / due over the range; 0 when none were due.</param>
public sealed record StatsTotals(
    int Planned, int Done, double CompletionRate, int FocusMinutes, int Sessions, int HabitsDue = 0, int HabitsDone = 0, double HabitRate = 0);

public sealed record HabitStreakDto(int HabitId, string Title, string Icon, int Current, int Best);

/// <summary>"On days you did X, you felt good N% of the time vs M% otherwise." Good = a mood of Good or Great.</summary>
public sealed record HabitMoodInsight(int HabitId, string Title, string Icon, double GoodRateWith, double GoodRateWithout, int DaysWith, int DaysWithout);

/// <param name="Days">One entry per calendar day in the range (days without activity included, with zeros).</param>
/// <param name="Threshold">Completion rate a day needs to count towards a streak.</param>
public sealed record StatsSummary(
    DateOnly From,
    DateOnly To,
    IReadOnlyList<DayStat> Days,
    StatsTotals Totals,
    int CurrentStreak,
    int BestStreak,
    double Threshold);

public sealed record WeekdayRate(DayOfWeek Day, double CompletionRate, int DaysCounted);

public sealed record StatsInsights(
    IReadOnlyList<TemplateDto> TopTemplates,
    IReadOnlyList<TaskDto> MostPostponed,
    WeekdayRate? BestWeekday,
    int TotalDone,
    int TotalFocusMinutes,
    int SessionsCompleted,
    int SessionsEndedEarly,
    IReadOnlyList<HabitStreakDto>? HabitStreaks = null,
    IReadOnlyList<HabitMoodInsight>? HabitMoods = null);

public sealed class StatsService(IFocusDbContext db, IClock clock)
{
    public const double DefaultThreshold = 0.8;
    public const int MaxRangeDays = 400;

    public async Task<StatsSummary> GetSummaryAsync(DateOnly? from, DateOnly? to, double? threshold, CancellationToken ct = default)
    {
        var end = to ?? clock.Today;
        var start = from ?? end.AddDays(-6);
        if (start > end) throw new ValidationException("'from' must be on or before 'to'.");
        if (end.DayNumber - start.DayNumber >= MaxRangeDays) throw new ValidationException($"The range can span at most {MaxRangeDays} days.");
        var goal = threshold ?? DefaultThreshold;
        if (goal is <= 0 or > 1) throw new ValidationException("Threshold must be greater than 0 and at most 1.");

        // All-time per-day counts are needed for streaks; the data is one row per planned task-day, so this stays small.
        var allDays = await PlanCountsAsync(null, null, ct);
        var focus = await db.FocusSessions.AsNoTracking()
            .Where(s => s.Date >= start && s.Date <= end && s.Status != FocusSessionStatus.Running)
            .GroupBy(s => s.Date)
            .Select(g => new { Date = g.Key, Seconds = g.Sum(s => s.ActualSeconds), Count = g.Count() })
            .ToDictionaryAsync(x => x.Date, ct);

        var notes = await db.DayNotes.AsNoTracking()
            .Where(n => n.Date >= start && n.Date <= end)
            .ToDictionaryAsync(n => n.Date, ct);

        var habitEnd = end < clock.Today ? end : clock.Today;
        var habits = await HabitLedger.HabitsForRangeAsync(db, start, habitEnd, ct);
        var ledger = await HabitLedger.LoadAsync(db, habits, start, habitEnd, ct);

        var byDate = allDays.ToDictionary(d => d.Date);
        var days = new List<DayStat>();
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            byDate.TryGetValue(d, out var counts);
            focus.TryGetValue(d, out var f);
            notes.TryGetValue(d, out var note);
            var (habitsDue, habitsDone) = d <= habitEnd ? ledger.Totals(d) : (0, 0);
            days.Add(new DayStat(d, counts?.Planned ?? 0, counts?.Done ?? 0, (f?.Seconds ?? 0) / 60, note?.Mood, note?.Reflection, habitsDue, habitsDone));
        }

        var planned = days.Sum(d => d.Planned);
        var done = days.Sum(d => d.Done);
        var due = days.Sum(d => d.HabitsDue);
        var habitsDoneTotal = days.Sum(d => d.HabitsDone);
        var totals = new StatsTotals(
            planned,
            done,
            planned == 0 ? 0 : Math.Round((double)done / planned, 3),
            focus.Values.Sum(f => f.Seconds) / 60,
            focus.Values.Sum(f => f.Count),
            due,
            habitsDoneTotal,
            due == 0 ? 0 : Math.Round((double)habitsDoneTotal / due, 3));

        var (current, best) = StreakCalculator.Compute(allDays, clock.Today, goal);
        return new StatsSummary(start, end, days, totals, current, best, goal);
    }

    public async Task<StatsInsights> GetInsightsAsync(CancellationToken ct = default)
    {
        var topTemplates = await db.Templates.AsNoTracking()
            .Where(t => t.UseCount > 0)
            .OrderByDescending(t => t.UseCount).ThenByDescending(t => t.LastUsedAt)
            .Take(5)
            .Select(Projections.Template)
            .ToListAsync(ct);

        var mostPostponed = await db.Tasks.AsNoTracking()
            .Where(t => t.Status == TaskItemStatus.Open
                && t.PlanEntries.Count(e => e.Outcome == PlanOutcome.NotCompleted) >= 2)
            .OrderByDescending(t => t.PlanEntries.Count(e => e.Outcome == PlanOutcome.NotCompleted))
            .Take(5)
            .Select(Projections.Task)
            .ToListAsync(ct);

        var today = clock.Today;
        var pastDays = (await PlanCountsAsync(null, today.AddDays(-1), ct)).Where(d => d.Planned > 0).ToList();
        var bestWeekday = pastDays
            .GroupBy(d => d.Date.DayOfWeek)
            .Where(g => g.Count() >= 2)
            .Select(g => new WeekdayRate(g.Key, Math.Round(g.Average(d => (double)d.Done / d.Planned), 3), g.Count()))
            .OrderByDescending(w => w.CompletionRate).ThenByDescending(w => w.DaysCounted)
            .FirstOrDefault();

        var sessions = await db.FocusSessions.AsNoTracking()
            .Where(s => s.Status != FocusSessionStatus.Running)
            .GroupBy(s => s.Status)
            .Select(g => new { Status = g.Key, Count = g.Count(), Seconds = g.Sum(s => s.ActualSeconds) })
            .ToListAsync(ct);

        var totalDone = await db.DayPlanEntries.CountAsync(e => e.Outcome == PlanOutcome.Completed, ct);
        var (habitStreaks, habitMoods) = await HabitInsightsAsync(ct);

        return new StatsInsights(
            topTemplates,
            mostPostponed,
            bestWeekday,
            totalDone,
            sessions.Sum(s => s.Seconds) / 60,
            sessions.FirstOrDefault(s => s.Status == FocusSessionStatus.Completed)?.Count ?? 0,
            sessions.FirstOrDefault(s => s.Status == FocusSessionStatus.EndedEarly)?.Count ?? 0,
            habitStreaks,
            habitMoods);
    }

    /// <summary>Minimum reflected days on each side (did / didn't do the habit) before a mood insight is shown.</summary>
    public const int MoodInsightMinDays = 5;

    private async Task<(List<HabitStreakDto>, List<HabitMoodInsight>)> HabitInsightsAsync(CancellationToken ct)
    {
        var today = clock.Today;
        var from = today.AddDays(-(MaxRangeDays - 1));
        var habits = await HabitLedger.HabitsForRangeAsync(db, from, today, ct);
        if (habits.Count == 0) return ([], []);
        var ledger = await HabitLedger.LoadAsync(db, habits, from, today, ct);

        // Streaks of the habits that still apply today, counted from their start like the habit grid does.
        var current = habits.Where(h => h.ArchivedAt is null && (h.Month is null || (h.Month.Value.Year == today.Year && h.Month.Value.Month == today.Month))).ToList();
        var streakFrom = current.Count == 0 ? from : current.Min(h => h.RepeatStart);
        var streakLedger = streakFrom < from ? await HabitLedger.LoadAsync(db, current, streakFrom, today, ct) : ledger;
        var streaks = current
            .Select(h => (Habit: h, Streak: streakLedger.Streak(h, h.RepeatStart, today)))
            .Where(x => x.Streak.Best > 0)
            .OrderByDescending(x => x.Streak.Current).ThenByDescending(x => x.Streak.Best)
            .Take(5)
            .Select(x => new HabitStreakDto(x.Habit.Id, x.Habit.Title, x.Habit.Icon, x.Streak.Current, x.Streak.Best))
            .ToList();

        // Mood vs habit, over past days that have a mood.
        var moods = await db.DayNotes.AsNoTracking()
            .Where(n => n.Date >= from && n.Date < today && n.Mood != null)
            .Select(n => new { n.Date, n.Mood })
            .ToListAsync(ct);

        var insights = new List<HabitMoodInsight>();
        foreach (var habit in habits)
        {
            int with = 0, withGood = 0, without = 0, withoutGood = 0;
            foreach (var m in moods)
            {
                var day = ledger.On(habit, m.Date);
                if (!day.Due) continue;
                var good = m.Mood >= Mood.Good;
                if (day.Done) { with++; if (good) withGood++; }
                else { without++; if (good) withoutGood++; }
            }
            if (with < MoodInsightMinDays || without < MoodInsightMinDays) continue;
            var rateWith = Math.Round((double)withGood / with, 3);
            var rateWithout = Math.Round((double)withoutGood / without, 3);
            if (rateWith - rateWithout >= 0.15)
                insights.Add(new HabitMoodInsight(habit.Id, habit.Title, habit.Icon, rateWith, rateWithout, with, without));
        }

        return (streaks, insights.OrderByDescending(i => i.GoodRateWith - i.GoodRateWithout).Take(3).ToList());
    }

    private async Task<List<DaySummary>> PlanCountsAsync(DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var query = db.DayPlanEntries.AsNoTracking();
        if (from is { } f) query = query.Where(e => e.Date >= f);
        if (to is { } t) query = query.Where(e => e.Date <= t);

        return await query
            .GroupBy(e => e.Date)
            .OrderBy(g => g.Key)
            .Select(g => new DaySummary(g.Key, g.Count(), g.Count(e => e.Outcome == PlanOutcome.Completed)))
            .ToListAsync(ct);
    }
}

public static class StreakCalculator
{
    /// <summary>
    /// A day "hits" when something was planned and at least <paramref name="threshold"/> of it got done.
    /// Days with nothing planned are neutral (rest days don't break a streak). Today only counts once it hits,
    /// so an in-progress day never breaks the current streak.
    /// </summary>
    public static (int Current, int Best) Compute(IEnumerable<DaySummary> days, DateOnly today, double threshold)
    {
        var planned = days
            .Where(d => d.Planned > 0 && d.Date <= today)
            .OrderBy(d => d.Date)
            .Select(d => (d.Date, Hit: (double)d.Done / d.Planned >= threshold - 1e-9))
            .Where(d => d.Date < today || d.Hit)
            .ToList();

        int best = 0, run = 0;
        foreach (var day in planned)
        {
            run = day.Hit ? run + 1 : 0;
            best = Math.Max(best, run);
        }

        return (run, best);
    }
}
