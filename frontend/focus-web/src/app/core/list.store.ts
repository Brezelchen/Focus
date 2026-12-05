import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { Api, errorMessage } from './api';
import { ListInput, TaskList } from './models';
import { PlannerStore } from './planner.store';
import { ToastService } from './toast.service';

/** The user's custom lists (shown in the sidebar). Reloads whenever the planner re-syncs, so counts stay current. */
@Injectable({ providedIn: 'root' })
export class ListStore {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly planner = inject(PlannerStore);
  private readonly router = inject(Router);

  readonly lists = signal<TaskList[]>([]);

  constructor() {
    effect(() => {
      this.planner.version();
      if (!this.planner.loaded()) return;
      untracked(() => void this.load().catch(() => undefined));
    });
  }

  async load(): Promise<void> {
    this.lists.set(await firstValueFrom(this.api.lists()));
  }

  async create(input: ListInput): Promise<TaskList | null> {
    const list = await this.run(this.api.createList(input));
    if (list) await this.load();
    return list;
  }

  async update(list: TaskList, input: ListInput): Promise<boolean> {
    const saved = await this.run(this.api.updateList(list.id, input));
    if (!saved) return false;
    // Showing or hiding the list changes what the backlog contains; the re-sync reloads the lists too.
    await this.planner.refresh();
    return true;
  }

  async remove(list: TaskList, deleteTasks: boolean): Promise<boolean> {
    if (!(await this.runVoid(this.api.deleteList(list.id, deleteTasks)))) return false;
    this.lists.update((all) => all.filter((l) => l.id !== list.id));
    if (isListUrl(this.router.url, list.id)) await this.router.navigate(['/']);
    await this.planner.refresh();
    this.toast.show(deleteTasks ? `Deleted "${list.name}" and its open tasks` : `Deleted "${list.name}". Its tasks are in the backlog now.`);
    return true;
  }

  /** Moves a list to a new position in the sidebar. */
  async move(from: number, to: number): Promise<void> {
    const lists = [...this.lists()];
    const [moved] = lists.splice(from, 1);
    if (!moved) return;
    lists.splice(to, 0, moved);
    this.lists.set(lists);
    if (!(await this.runVoid(this.api.reorderLists(lists.map((l) => l.id))))) await this.load();
  }

  /** Runs a request; a failure becomes a toast and null. */
  private async run<T>(request: Observable<T>): Promise<T | null> {
    try {
      return await firstValueFrom(request);
    } catch (err) {
      this.toast.error(errorMessage(err));
      return null;
    }
  }

  /** Runs a request without a response body (204); returns whether it worked. */
  private async runVoid(request: Observable<unknown>): Promise<boolean> {
    try {
      await firstValueFrom(request, { defaultValue: undefined });
      return true;
    } catch (err) {
      this.toast.error(errorMessage(err));
      return false;
    }
  }
}

/** Whether a URL is that list's page. Compares the whole segment: "/lists/12" also starts with "/lists/1". */
export function isListUrl(url: string, id: number): boolean {
  return url.split(/[?#]/)[0] === `/lists/${id}`;
}
