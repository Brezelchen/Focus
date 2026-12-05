import { parseIsoDate, toIsoDate } from './dates';
import { Habit, HabitDayItem, HabitTimeOfDay, IsoDate } from './models';

/** Amounts can be fractions (0.5 l); like the server, keep two decimals. */
export function roundAmount(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "0.5" or "0,5" depending on the browser's locale; no grouping, so it parses back. */
export function formatAmount(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2, useGrouping: false });
}

/** Reads a typed amount; accepts "0.5" and "0,5". Empty = 0, nonsense = null. */
export function parseAmount(text: string): number | null {
  const s = text.trim().replace(',', '.');
  if (!/^\d*\.?\d*$/.test(s)) return null;
  const n = Number(s === '.' ? '0' : s || '0');
  return Number.isFinite(n) ? roundAmount(n) : null;
}

/** "5/8 h", "2/≤3 cups" for limits, "" for simple ticks. */
export function progressLabel(habit: Habit, count: number): string {
  if (habit.target === null) return '';
  const unit = habit.unit ? ` ${habit.unit}` : '';
  const [c, t] = [formatAmount(count), formatAmount(habit.target)];
  return habit.kind === 'avoid' ? `${c}/≤${t}${unit}` : `${c}/${t}${unit}`;
}

/** The count after tapping a habit: ticks toggle, counted habits go up by one. */
export function nextCount(item: HabitDayItem): number {
  if (item.habit.target === null) return item.count > 0 ? 0 : 1;
  return roundAmount(item.count + 1);
}

/** An avoid habit with a target, e.g. "Coffee ≤ 2 cups". */
export function isLimit(habit: Habit): boolean {
  return habit.kind === 'avoid' && habit.target !== null;
}

/**
 * Whether a count completes the habit (mirrors the server). Limits are never met on their own, since 0 is always
 * under the limit: the day must be confirmed and the count at or under the target.
 */
export function meets(habit: Habit, count: number, confirmed = false): boolean {
  if (isLimit(habit)) return confirmed && count <= habit.target!;
  return count >= (habit.target ?? 1);
}

/** How full a counted habit is, 0..1 (limits: how much of the allowance is used). */
export function fillRatio(habit: Habit, count: number): number {
  if (habit.target === null) return count > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, count / habit.target));
}

/** Limits can be exceeded; that's the only "over" state. */
export function isOverLimit(habit: Habit, count: number): boolean {
  return isLimit(habit) && count > habit.target!;
}

/** The time of day a moment belongs to, for ordering habits. */
export function partOfDay(hour: number): Exclude<HabitTimeOfDay, 'anytime'> | 'afternoon' {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/** Morning habits first in the morning, evening habits first in the evening; otherwise the list order. */
export function orderForNow<T extends { habit: Habit }>(items: T[], hour: number): T[] {
  const now = partOfDay(hour);
  const rank = (t: HabitTimeOfDay): number => {
    if (t === 'anytime') return 1;
    if (now === 'afternoon') return t === 'morning' ? 0 : 2;
    return t === now ? 0 : 2;
  };
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rank(a.item.habit.timeOfDay) - rank(b.item.habit.timeOfDay) || a.i - b.i)
    .map((x) => x.item);
}

/** The 1st of the month of a date. */
export function monthOf(date: IsoDate): IsoDate {
  return `${date.slice(0, 7)}-01`;
}

export function addMonths(month: IsoDate, delta: number): IsoDate {
  const d = parseIsoDate(monthOf(month));
  return toIsoDate(new Date(d.getFullYear(), d.getMonth() + delta, 1));
}

/** "December 2026". */
export function monthLabel(month: IsoDate): string {
  return parseIsoDate(monthOf(month)).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** "December". */
export function monthName(month: IsoDate): string {
  return parseIsoDate(monthOf(month)).toLocaleDateString('en-US', { month: 'long' });
}

const MONTH_REVIEW_KEY = 'focus.monthReviewDone.';

/** Whether this browser already did (or skipped) the month review for a month. */
export function monthReviewDone(month: IsoDate): boolean {
  try {
    return localStorage.getItem(MONTH_REVIEW_KEY + monthOf(month)) === '1';
  } catch {
    return false;
  }
}

export function markMonthReviewDone(month: IsoDate): void {
  try {
    localStorage.setItem(MONTH_REVIEW_KEY + monthOf(month), '1');
  } catch {
    /* storage unavailable */
  }
}

const TAKEN_BACK_KEY = 'focus.limitTakenBack';
const TAKEN_BACK_MAX = 100;

/**
 * Remembers on this device whether a limit day's confirmation was taken back ("Not done yet", Reset).
 * The server stores such a day like one never touched, and the check-in dialog ticks untouched days.
 */
export function rememberConfirmation(habitId: number, date: IsoDate, confirmed: boolean): void {
  const key = `${habitId}:${date}`;
  const keys = takenBack().filter((k) => k !== key);
  if (!confirmed) keys.push(key);
  try {
    localStorage.setItem(TAKEN_BACK_KEY, JSON.stringify(keys.slice(-TAKEN_BACK_MAX)));
  } catch {
    /* storage unavailable */
  }
}

export function confirmationTakenBack(habitId: number, date: IsoDate): boolean {
  return takenBack().includes(`${habitId}:${date}`);
}

function takenBack(): string[] {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(TAKEN_BACK_KEY) ?? '[]');
    return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** Emoji choices for a month's intention (month review and the Habits page). */
export const INTENTION_EMOJIS = ['🌙', '🌱', '🔥', '🧘', '💪', '📚', '🌊', '☀️', '🎯', '💛'];
