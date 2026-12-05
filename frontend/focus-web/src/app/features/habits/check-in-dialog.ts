import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { longDate } from '../../core/dates';
import { confirmationTakenBack, formatAmount, isLimit, isOverLimit, meets, parseAmount, progressLabel, rememberConfirmation, roundAmount } from '../../core/habits';
import { Habit, IsoDate } from '../../core/models';

export interface CheckInData {
  habit: Habit;
  date: IsoDate;
  count: number;
  skipped: boolean;
  confirmed: boolean;
}

export interface CheckInResult {
  count: number;
  skipped: boolean;
  /** Limits only; undefined for other habits. */
  confirmed?: boolean;
}

/** Sets a habit's count for one day, or marks the day as a rest day. */
@Component({
  selector: 'app-check-in-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="box glass" (submit)="$event.preventDefault(); save()">
      <h2><span aria-hidden="true">{{ data.habit.icon }}</span> {{ data.habit.title }}</h2>
      <p class="muted when">{{ when }}</p>

      @if (data.habit.countsFocusMinutes) {
        <p class="muted">This one fills up from your focus sessions ({{ data.count }} min so far).</p>
      } @else if (data.habit.target !== null) {
        <div class="stepper" [class.off]="skipped()">
          <button type="button" class="icon-btn big" (click)="add(-1)" aria-label="One less" [disabled]="skipped() || count() === 0">−</button>
          <input class="input num" inputmode="decimal" maxlength="7" [value]="text()" [class.invalid]="invalid()" [attr.aria-invalid]="invalid()" (input)="setCount($event)" (focus)="selectAll($event)" aria-label="Count" [disabled]="skipped()" cdkFocusInitial />
          <button type="button" class="icon-btn big" (click)="add(1)" aria-label="One more" [disabled]="skipped()">+</button>
        </div>
        <p class="progress" [class.met]="met()" [class.over]="over()">{{ label() }} {{ met() ? '✓' : '' }}</p>
        @if (limit) {
          <label class="tick">
            <input type="checkbox" [checked]="confirmed()" (change)="confirmed.set(!confirmed())" [disabled]="skipped()" />
            ✋ Stayed within the limit
          </label>
        } @else {
          <!-- Shortcut for days you don't want to count: fills in the goal. -->
          <label class="tick">
            <input type="checkbox" [checked]="met()" (change)="toggleGoal()" [disabled]="skipped()" />
            🎯 Reached the goal
          </label>
        }
      } @else {
        <label class="tick">
          <input type="checkbox" [checked]="count() > 0" (change)="count.set(count() > 0 ? 0 : 1)" [disabled]="skipped()" />
          {{ data.habit.kind === 'avoid' ? 'Stayed clear' : 'Done' }}
        </label>
      }

      <label class="tick rest">
        <input type="checkbox" [checked]="skipped()" (change)="skipped.set(!skipped())" />
        <span class="rest-text">
          😴 Rest day
          <small class="muted">Sick, travelling… keeps your streak</small>
        </span>
      </label>

      <div class="actions">
        <button type="button" class="btn btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="invalid() && !skipped()">Save</button>
      </div>
    </form>
  `,
  styles: `
    .box { width: 360px; max-width: 100%; padding: 24px; background: var(--surface-strong); }
    h2 { font-size: 20px; margin: 0; }
    .when { margin: 2px 0 16px; font-size: 14px; }
    .stepper { display: flex; align-items: center; justify-content: center; gap: 10px; }
    .stepper.off { opacity: 0.5; }
    .big { width: 44px; height: 44px; font-size: 22px; }
    .num { width: 96px; height: 44px; text-align: center; font-size: 20px; font-weight: 700; }
    .num.invalid { border-color: var(--danger); }
    .progress { text-align: center; font-weight: 700; color: var(--text-muted); margin: 8px 0 12px; }
    .progress.met { color: var(--success); }
    .progress.over { color: var(--danger); }
    .tick { display: flex; align-items: center; gap: 8px; font-weight: 600; margin: 8px 0; cursor: pointer; }
    .tick input { width: 18px; height: 18px; accent-color: var(--accent-2); }
    /* Label and hint stacked, so the hint doesn't squeeze "Rest day" onto two lines. */
    .rest { align-items: flex-start; margin-top: 12px; }
    .rest input { margin-top: 2px; flex: none; }
    .rest-text { display: flex; flex-direction: column; gap: 2px; }
    .rest small { font-size: 12px; font-weight: 500; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  `,
})
export class CheckInDialog {
  protected readonly data = inject<CheckInData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CheckInResult>>(DialogRef);

  protected readonly when = longDate(this.data.date);
  protected readonly limit = isLimit(this.data.habit);
  /** Counted goals start filled in on an empty day, so "Reached the goal" is ticked by default. */
  protected readonly count = signal(
    !this.limit && !this.data.habit.countsFocusMinutes && this.data.habit.target !== null && this.data.count === 0 && !this.data.skipped
      ? this.data.habit.target
      : this.data.count,
  );
  /** What the field shows. Kept apart from the count so typing "0," isn't rewritten to "0" mid-way. */
  protected readonly text = signal(formatAmount(this.count()));
  protected readonly invalid = signal(false);
  protected readonly skipped = signal(this.data.skipped);
  /** Limits start ticked on an empty day: nothing logged usually means you stayed within it. */
  protected readonly confirmed = signal(
    this.data.confirmed ||
      (this.limit && this.data.count === 0 && !this.data.skipped && !confirmationTakenBack(this.data.habit.id, this.data.date)),
  );
  protected readonly label = computed(() => progressLabel(this.data.habit, this.count()));
  protected readonly met = computed(() => meets(this.data.habit, this.count(), this.confirmed()));
  protected readonly over = computed(() => isOverLimit(this.data.habit, this.count()));

  protected add(delta: number): void {
    this.changeCount(Math.max(0, Math.min(9999, roundAmount(this.count() + delta))));
  }

  /** Accepts fractions like "0,5" or "0.5". */
  protected setCount(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    this.text.set(raw);
    const n = parseAmount(raw);
    this.invalid.set(n === null || n > 9999);
    if (n !== null && n <= 9999) this.changeCount(n, false);
  }

  /** Typing replaces the prefilled number instead of appending to it. */
  protected selectAll(e: Event): void {
    (e.target as HTMLInputElement).select();
  }

  /** Ticking sets the count to the goal; unticking clears it. */
  protected toggleGoal(): void {
    this.changeCount(this.met() ? 0 : (this.data.habit.target ?? 1));
  }

  /** Logging an amount un-ticks the limit confirmation; back to 0 ticks it again. */
  private changeCount(n: number, updateField = true): void {
    this.count.set(n);
    if (updateField) {
      this.text.set(formatAmount(n));
      this.invalid.set(false);
    }
    if (this.limit) this.confirmed.set(n === 0);
  }

  protected save(): void {
    if (this.limit && !this.skipped()) rememberConfirmation(this.data.habit.id, this.data.date, this.confirmed());
    this.ref.close({
      count: this.skipped() || this.data.habit.countsFocusMinutes ? 0 : this.count(),
      skipped: this.skipped(),
      confirmed: this.limit ? !this.skipped() && this.confirmed() : undefined,
    });
  }
}
