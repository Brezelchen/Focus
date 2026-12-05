import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { Api } from '../../core/api';
import { ListDetail, Subtask, Task } from '../../core/models';
import { PlannerStore } from '../../core/planner.store';
import { TaskAction, TaskCard } from '../../shared/task-card';
import { TaskDialogs } from '../today/task-dialogs';
import { ListDialogs } from './list-dialogs';

/** One custom list: add to it, tick things off, plan items for today. */
@Component({
  selector: 'app-list-page',
  imports: [TaskCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      @if (detail(); as d) {
        <header class="head glass">
          <span class="icon" aria-hidden="true">{{ d.list.icon }}</span>
          <div class="titles">
            <h1>{{ d.list.name }}</h1>
            <p class="muted">
              {{ d.open.length }} open
              ·
              @if (d.list.showInBacklog) {
                <span title="Unplanned tasks of this list also show in the backlog">📥 shown in the backlog</span>
              } @else {
                <span title="This list's tasks only show here">🙈 hidden from the backlog</span>
              }
            </p>
          </div>
          <button class="btn btn-ghost" type="button" (click)="listDialogs.edit(d.list)">✏️ Edit list</button>
        </header>

        <div class="add glass">
          <span class="plus" aria-hidden="true">＋</span>
          <input
            class="add-input"
            [placeholder]="'Add to ' + d.list.name + '…  #tag ~30m @fri'"
            [value]="text()"
            (input)="text.set(value($event))"
            (keydown.enter)="add()"
            maxlength="300"
            [attr.aria-label]="'Add a task to ' + d.list.name"
          />
          <button class="btn btn-primary" type="button" (click)="add()" [disabled]="!text().trim() || adding()">Add</button>
        </div>

        <section class="tasks glass">
          @for (task of d.open; track task.id) {
            <app-task-card
              [task]="task"
              location="list"
              (toggle)="toggle(task, $event)"
              (action)="onAction(task, $event)"
              (subtaskToggle)="toggleSubtask(task, $event)"
              animate.enter="enter-fade-up"
            />
          } @empty {
            <p class="muted empty">Nothing here yet. Add the first item above ✨</p>
          }
        </section>

        @if (d.done.length) {
          <section class="done">
            <button class="done-toggle muted" type="button" (click)="showDone.set(!showDone())" [attr.aria-expanded]="showDone()">
              {{ showDone() ? '▾' : '▸' }} Done recently · {{ d.done.length }}
            </button>
            @if (showDone()) {
              <div class="tasks glass">
                @for (task of d.done; track task.id) {
                  <app-task-card [task]="task" location="list" [compact]="true" (toggle)="toggle(task, $event)" (action)="onAction(task, $event)" />
                }
              </div>
            }
          </section>
        }
      } @else if (missing()) {
        <div class="head glass">
          <p>This list doesn't exist (anymore).</p>
        </div>
      }
    </div>
  `,
  styles: `
    .page { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .head { display: flex; align-items: center; gap: 16px; padding: 20px 24px; border-radius: var(--radius-lg, 24px); }
    .icon {
      display: grid; place-items: center; width: 56px; height: 56px; flex: none;
      border-radius: 18px; font-size: 30px; background: var(--surface-strong); box-shadow: var(--shadow);
    }
    .titles { flex: 1; min-width: 0; }
    h1 { margin: 0; font: 800 28px var(--font-display); overflow-wrap: anywhere; }
    .titles p { margin: 2px 0 0; font-size: 14px; }
    .add { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 18px; border-radius: var(--radius-pill); transition: box-shadow 0.3s; }
    /* The ring goes around the rounded bar (as on Today), not the square input inside it. */
    .add:focus-within { box-shadow: var(--shadow-lift), var(--focus-ring); }
    .plus { font-size: 20px; color: var(--accent-2); font-weight: 800; }
    .add-input { flex: 1; min-width: 0; height: 40px; border: 0; background: transparent; font: inherit; font-size: 16px; color: inherit; }
    .add-input:focus, .add-input:focus-visible { outline: none; box-shadow: none; }
    .add-input::placeholder { color: var(--text-faint); }
    .tasks { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--radius); }
    .empty { text-align: center; margin: 16px 0; }
    .done-toggle { border: 0; background: none; font: inherit; font-weight: 700; cursor: pointer; padding: 4px 8px; margin-bottom: 8px; }
    @media (max-width: 560px) {
      .head { padding: 16px; gap: 12px; flex-wrap: wrap; }
      .icon { width: 44px; height: 44px; font-size: 24px; border-radius: 14px; }
      h1 { font-size: 22px; }
      .head .btn { width: 100%; }
    }
  `,
})
export class ListPage {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly title = inject(Title);
  protected readonly store = inject(PlannerStore);
  protected readonly listDialogs = inject(ListDialogs);
  private readonly taskDialogs = inject(TaskDialogs);

  private readonly id = toSignal(this.route.paramMap.pipe(map((p) => Number(p.get('id')))), { initialValue: NaN });
  protected readonly detail = signal<ListDetail | null>(null);
  protected readonly missing = signal(false);
  protected readonly text = signal('');
  protected readonly adding = signal(false);
  protected readonly showDone = signal(false);
  private readonly listId = computed(() => this.detail()?.list.id ?? null);
  private request = 0;

  constructor() {
    // Reload when the list changes or anything was changed anywhere (the planner re-synced).
    effect(() => {
      const id = this.id();
      this.store.version();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const name = this.detail()?.list.name;
      if (name) this.title.setTitle(`${name} · Focus`);
    });
  }

  private async load(id: number): Promise<void> {
    if (!Number.isInteger(id)) return;
    const request = ++this.request;
    if (this.detail()?.list.id !== id) {
      this.detail.set(null);
      this.showDone.set(false);
    }
    try {
      const detail = await firstValueFrom(this.api.list(id));
      if (request !== this.request) return;
      this.detail.set(detail);
      this.missing.set(false);
    } catch {
      if (request === this.request) this.missing.set(true);
    }
  }

  protected async add(): Promise<void> {
    const text = this.text().trim();
    const listId = this.listId();
    if (!text || listId === null || this.adding()) return;
    this.adding.set(true);
    const created = await this.store.quickAdd(text, 'backlog', listId).finally(() => this.adding.set(false));
    if (created) this.text.set('');
  }

  protected toggle(task: Task, origin: { x: number; y: number }): void {
    if (task.status === 'done') void this.store.reopen(task);
    else void this.store.complete(task, origin);
  }

  protected onAction(task: Task, action: TaskAction): void {
    switch (action) {
      case 'edit':
        return this.taskDialogs.editTask(task);
      case 'delete':
        return void this.store.remove(task);
      case 'template':
        return void this.store.saveAsTemplate(task);
      case 'untemplate':
        return void this.store.removeFromTemplates(task);
      case 'toToday':
        return void this.store.planForToday(task);
      case 'toBacklog':
        return void this.store.unplan(task);
      case 'reopen':
        return void this.store.reopen(task);
      case 'focus':
        return;
    }
  }

  protected async toggleSubtask(task: Task, subtask: Subtask): Promise<void> {
    // Ticking a step doesn't re-sync the planner, so reload this page's copy of the task.
    await this.store.toggleSubtask(task, subtask);
    await this.load(this.id());
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}
