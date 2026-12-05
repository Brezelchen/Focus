import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LIST_ICONS, iconChoices, suggestIcon } from '../../core/icons';
import { ListInput, TaskList } from '../../core/models';

export interface ListEditorData {
  /** Null to create a new list. */
  list: TaskList | null;
}

const DEFAULT_ICON = '📋';

export type ListEditorResult = { kind: 'save'; input: ListInput } | { kind: 'delete'; deleteTasks: boolean };


/** Creates or edits a custom list; editing also offers to delete it. */
@Component({
  selector: 'app-list-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="box glass" (submit)="$event.preventDefault(); save()">
      <h2>{{ data.list ? 'Edit list' : 'New list' }}</h2>

      <label class="field">
        <span>Name</span>
        <input
          class="input"
          [value]="name()"
          (input)="setName(value($event))"
          maxlength="40"
          placeholder="e.g. Groceries, Books to read, Gift ideas"
          cdkFocusInitial
          autofocus
        />
      </label>

      <div class="field">
        <span>Icon</span>
        <div class="icons">
          @for (i of choices(); track i) {
            <button type="button" class="emoji" [class.on]="icon() === i" (click)="pickIcon(i)" [attr.aria-label]="'Icon ' + i">{{ i }}</button>
          }
          <button type="button" class="emoji more" (click)="iconsOpen.set(!iconsOpen())" [attr.aria-expanded]="iconsOpen()" [title]="iconsOpen() ? 'Fewer icons' : 'More icons'">{{ iconsOpen() ? '–' : '⋯' }}</button>
        </div>
      </div>

      <label class="toggle">
        <input type="checkbox" [checked]="showInBacklog()" (change)="showInBacklog.set(!showInBacklog())" />
        <span>
          <strong>Show in the backlog</strong>
          <small class="muted">
            {{ showInBacklog() ? 'Its tasks appear in the backlog too, ready to plan.' : 'Its tasks only appear on this list’s page.' }}
          </small>
        </span>
      </label>

      @if (data.list; as list) {
        <details class="danger-zone">
          <summary>Delete this list</summary>
          @if (list.openCount > 0) {
            <label class="toggle small">
              <input type="checkbox" [checked]="deleteTasks()" (change)="deleteTasks.set(!deleteTasks())" />
              <span>
                Also delete its {{ list.openCount }} open {{ list.openCount === 1 ? 'task' : 'tasks' }}
                <small class="muted">{{ deleteTasks() ? '' : 'Otherwise they move to the backlog.' }}</small>
              </span>
            </label>
          }
          <button type="button" class="btn btn-danger" (click)="remove()">🗑️ Delete “{{ list.name }}”</button>
        </details>
      }

      <div class="actions">
        <button type="button" class="btn btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="!name().trim()">{{ data.list ? 'Save' : 'Create list' }}</button>
      </div>
    </form>
  `,
  styles: `
    .box { width: 440px; max-width: 100%; padding: 24px; background: var(--surface-strong); }
    h2 { font-size: 22px; margin: 0 0 16px; }
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
    .field > span { font-size: 13px; font-weight: 700; color: var(--text-muted); }
    .icons { display: flex; flex-wrap: wrap; gap: 4px; }
    .emoji.more { font-size: 16px; font-weight: 800; color: var(--text-muted); }
    .emoji {
      width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--surface-border); background: var(--surface);
      font-size: 18px; cursor: pointer; transition: transform 0.2s var(--ease-spring);
      &:hover { transform: translateY(-1px); }
      &.on { background: var(--accent-grad); border-color: transparent; }
    }
    .toggle { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; margin-bottom: 8px; }
    .toggle input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--accent-2); flex: none; }
    .toggle span { display: flex; flex-direction: column; gap: 2px; }
    .toggle small { font-size: 12px; font-weight: 500; }
    .toggle.small { font-weight: 600; font-size: 14px; }
    .danger-zone { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--surface-border); }
    .danger-zone summary { cursor: pointer; font-weight: 700; color: var(--danger); margin-bottom: 10px; }
    .btn-danger { background: color-mix(in srgb, var(--danger) 14%, var(--surface)); color: var(--danger); border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent); }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
  `,
})
export class ListEditor {
  protected readonly data = inject<ListEditorData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ListEditorResult>>(DialogRef);

  protected readonly name = signal(this.data.list?.name ?? '');
  protected readonly icon = signal(this.data.list?.icon ?? DEFAULT_ICON);
  /** Follow the name with a guessed icon until one is picked by hand (new lists, or ones still on the default). */
  private readonly autoIcon = signal(!this.data.list || this.data.list.icon === DEFAULT_ICON);
  protected readonly choices = computed(() => iconChoices(LIST_ICONS, this.iconsOpen(), this.guess(), this.icon()));
  /** The latest icon guessed from the title, so it stays pickable after choosing another. */
  private readonly guess = signal<string | null>(null);
  protected readonly iconsOpen = signal(false);
  protected readonly showInBacklog = signal(this.data.list?.showInBacklog ?? true);
  protected readonly deleteTasks = signal(false);

  protected setName(name: string): void {
    this.name.set(name);
    const guess = suggestIcon(name);
    if (guess) this.guess.set(guess);
    if (this.autoIcon()) this.icon.set(guess ?? DEFAULT_ICON);
  }

  protected pickIcon(icon: string): void {
    this.icon.set(icon);
    this.autoIcon.set(false);
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected save(): void {
    const name = this.name().trim();
    if (!name) return;
    this.ref.close({ kind: 'save', input: { name, icon: this.icon(), showInBacklog: this.showInBacklog() } });
  }

  protected remove(): void {
    this.ref.close({ kind: 'delete', deleteTasks: this.deleteTasks() });
  }
}
