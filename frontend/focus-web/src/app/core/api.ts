import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { todayIso } from './dates';
import {
  Day,
  DayNote,
  FocusSession,
  FocusSessionStatus,
  Habit,
  HabitDay,
  HabitDayItem,
  HabitHistory,
  HabitInput,
  HabitMonth,
  HabitMonthNote,
  IsoDate,
  ListDetail,
  ListInput,
  Mood,
  RecurrenceInput,
  RolloverResult,
  StatsInsights,
  StatsSummary,
  Tag,
  TagColor,
  Task,
  TaskInput,
  TaskList,
  Template,
  TemplateInput,
} from './models';

/** Tells the API the user's local calendar date, so "today" follows the user's time zone. */
export const localDateInterceptor: HttpInterceptorFn = (req, next) =>
  next(req.url.startsWith('/api') ? req.clone({ setHeaders: { 'X-Local-Date': todayIso() } }) : req);

/** Typed client for the Focus API. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  // Days
  day(date: IsoDate): Observable<Day> {
    return this.http.get<Day>(`/api/days/${date}`);
  }
  rollover(): Observable<RolloverResult> {
    return this.http.post<RolloverResult>('/api/days/rollover', {});
  }
  /** Saves the end-of-day reflection; resolves to null when the (empty) note was deleted. */
  saveNote(date: IsoDate, mood: Mood | null, reflection: string | null): Observable<DayNote | null> {
    return this.http.put<DayNote | null>(`/api/days/${date}/note`, { mood, reflection });
  }

  // Lists
  lists(): Observable<TaskList[]> {
    return this.http.get<TaskList[]>('/api/lists');
  }
  list(id: number): Observable<ListDetail> {
    return this.http.get<ListDetail>(`/api/lists/${id}`);
  }
  createList(input: ListInput): Observable<TaskList> {
    return this.http.post<TaskList>('/api/lists', input);
  }
  updateList(id: number, input: ListInput): Observable<TaskList> {
    return this.http.put<TaskList>(`/api/lists/${id}`, input);
  }
  /** Its tasks move to the backlog, or with deleteTasks its open tasks are deleted. */
  deleteList(id: number, deleteTasks: boolean): Observable<void> {
    return this.http.delete<void>(`/api/lists/${id}`, { params: { deleteTasks } });
  }
  reorderLists(ids: number[]): Observable<void> {
    return this.http.put<void>('/api/lists/order', { ids });
  }

  // Tasks
  backlog(): Observable<Task[]> {
    return this.http.get<Task[]>('/api/tasks');
  }
  quickAdd(text: string, plannedDate: IsoDate | null, listId: number | null = null): Observable<Task> {
    return this.http.post<Task>('/api/tasks/quick', { text, plannedDate, listId });
  }
  updateTask(id: number, input: TaskInput): Observable<Task> {
    return this.http.put<Task>(`/api/tasks/${id}`, input);
  }
  /** Marks a task done today, or on `on` (a past day the task was planned for). */
  complete(id: number, on?: IsoDate): Observable<Task> {
    return this.http.post<Task>(`/api/tasks/${id}/complete`, {}, on ? { params: { on } } : {});
  }
  reopen(id: number): Observable<Task> {
    return this.http.post<Task>(`/api/tasks/${id}/reopen`, {});
  }
  move(id: number, date: IsoDate | null, index: number): Observable<Task> {
    return this.http.post<Task>(`/api/tasks/${id}/move`, { date, index });
  }
  deleteTask(id: number): Observable<void> {
    return this.http.delete<void>(`/api/tasks/${id}`);
  }
  /** Makes a task repeat (it becomes a recurring template), or stops it with null. */
  setRepeat(taskId: number, repeat: RecurrenceInput | null): Observable<Task> {
    return this.http.put<Task>(`/api/tasks/${taskId}/repeat`, { repeat });
  }
  addSubtask(taskId: number, title: string): Observable<Task> {
    return this.http.post<Task>(`/api/tasks/${taskId}/subtasks`, { title });
  }
  updateSubtask(taskId: number, subtaskId: number, patch: { title?: string; isDone?: boolean }): Observable<Task> {
    return this.http.patch<Task>(`/api/tasks/${taskId}/subtasks/${subtaskId}`, patch);
  }
  deleteSubtask(taskId: number, subtaskId: number): Observable<Task> {
    return this.http.delete<Task>(`/api/tasks/${taskId}/subtasks/${subtaskId}`);
  }
  saveAsTemplate(id: number): Observable<Template> {
    return this.http.post<Template>(`/api/tasks/${id}/save-as-template`, {});
  }

  // Templates
  templates(): Observable<Template[]> {
    return this.http.get<Template[]>('/api/templates');
  }
  /** Sets a template's repeat rule, or stops it with null. */
  setTemplateRepeat(id: number, repeat: RecurrenceInput | null): Observable<Template> {
    return this.http.put<Template>(`/api/templates/${id}/repeat`, { repeat });
  }
  updateTemplate(id: number, input: TemplateInput): Observable<Template> {
    return this.http.put<Template>(`/api/templates/${id}`, input);
  }
  deleteTemplate(id: number): Observable<void> {
    return this.http.delete<void>(`/api/templates/${id}`);
  }
  instantiate(id: number, date: IsoDate | null, index: number | null): Observable<Task> {
    return this.http.post<Task>(`/api/templates/${id}/instantiate`, { date, index });
  }

  // Tags
  tags(): Observable<Tag[]> {
    return this.http.get<Tag[]>('/api/tags');
  }
  createTag(name: string, color?: TagColor): Observable<Tag> {
    return this.http.post<Tag>('/api/tags', { name, color });
  }

  // Focus sessions
  startSession(taskIds: number[], plannedMinutes: number): Observable<FocusSession> {
    return this.http.post<FocusSession>('/api/focus-sessions', { taskIds, plannedMinutes });
  }
  finishSession(id: number, status: Exclude<FocusSessionStatus, 'running'>, actualSeconds: number): Observable<FocusSession> {
    return this.http.post<FocusSession>(`/api/focus-sessions/${id}/finish`, { status, actualSeconds });
  }

  // Habits
  /** The base list, plus that month's habits when `month` (yyyy-MM-dd, any day of the month) is given. */
  habits(month?: IsoDate): Observable<Habit[]> {
    return this.http.get<Habit[]>('/api/habits', month ? { params: { month: month.slice(0, 7) } } : {});
  }
  createHabit(input: HabitInput): Observable<Habit> {
    return this.http.post<Habit>('/api/habits', input);
  }
  updateHabit(id: number, input: HabitInput): Observable<Habit> {
    return this.http.put<Habit>(`/api/habits/${id}`, input);
  }
  deleteHabit(id: number): Observable<void> {
    return this.http.delete<void>(`/api/habits/${id}`);
  }
  archiveHabit(id: number, archived: boolean): Observable<Habit> {
    return this.http.post<Habit>(`/api/habits/${id}/${archived ? 'archive' : 'unarchive'}`, {});
  }
  reorderHabits(ids: number[]): Observable<void> {
    return this.http.post<void>('/api/habits/reorder', { ids });
  }
  /** Carries month habits over (all, or `habitIds`); returns the target month's habits. */
  copyHabitMonth(from: IsoDate, to: IsoDate, habitIds: number[] | null = null): Observable<Habit[]> {
    return this.http.post<Habit[]>('/api/habits/copy-month', { from, to, habitIds });
  }
  habitDay(date: IsoDate): Observable<HabitDay> {
    return this.http.get<HabitDay>(`/api/habits/day/${date}`);
  }
  /** Sets a day's count (0 clears it), or marks it as a rest day. */
  /** `confirmed` (limits only) is left out to keep the day's current confirmation. */
  checkIn(habitId: number, date: IsoDate, count: number, skipped = false, confirmed?: boolean): Observable<HabitDayItem> {
    return this.http.put<HabitDayItem>(`/api/habits/${habitId}/check-ins/${date}`, { count, skipped, confirmed });
  }
  habitMonth(month: IsoDate): Observable<HabitMonth> {
    return this.http.get<HabitMonth>(`/api/habits/month/${month.slice(0, 7)}`);
  }
  habitHistory(habitId: number, from?: IsoDate, to?: IsoDate): Observable<HabitHistory> {
    const params: Record<string, string> = {};
    if (from) params['from'] = from;
    if (to) params['to'] = to;
    return this.http.get<HabitHistory>(`/api/habits/${habitId}/history`, { params });
  }
  /** Saves the month's intention; resolves to null when (empty and) deleted. */
  saveHabitMonthNote(month: IsoDate, word: string | null, emoji: string | null): Observable<HabitMonthNote | null> {
    return this.http.put<HabitMonthNote | null>(`/api/habits/month/${month.slice(0, 7)}/note`, { word, emoji });
  }

  // Stats
  statsSummary(from: IsoDate, to: IsoDate): Observable<StatsSummary> {
    return this.http.get<StatsSummary>('/api/stats/summary', { params: { from, to } });
  }
  statsInsights(): Observable<StatsInsights> {
    return this.http.get<StatsInsights>('/api/stats/insights');
  }
}

/** Human-readable message from an API error (RFC 7807 problem details) or a network failure. */
export function errorMessage(err: unknown): string {
  const e = err as { status?: number; error?: { detail?: string; title?: string } };
  if (e?.status === 0) {
    return typeof navigator !== 'undefined' && !navigator.onLine
      ? "You're offline, so this change wasn't saved."
      : "Can't reach the Focus server. Is it running?";
  }
  return e?.error?.detail ?? e?.error?.title ?? 'Something went wrong.';
}
