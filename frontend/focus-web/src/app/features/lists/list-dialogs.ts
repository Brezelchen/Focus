import { Dialog } from '@angular/cdk/dialog';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ListStore } from '../../core/list.store';
import { TaskList } from '../../core/models';
import { ListEditor, ListEditorData, ListEditorResult } from './list-editor';

/** Opens the list editor and saves the result. Used by the sidebar, the list page and the command palette. */
@Injectable({ providedIn: 'root' })
export class ListDialogs {
  private readonly dialog = inject(Dialog);
  private readonly lists = inject(ListStore);
  private readonly router = inject(Router);

  /** Creates a list and opens it. */
  create(): void {
    this.open(null).subscribe(async (r) => {
      if (r?.kind !== 'save') return;
      const list = await this.lists.create(r.input);
      if (list) await this.router.navigate(['/lists', list.id]);
    });
  }

  edit(list: TaskList): void {
    this.open(list).subscribe((r) => {
      if (r?.kind === 'save') void this.lists.update(list, r.input);
      else if (r?.kind === 'delete') void this.lists.remove(list, r.deleteTasks);
    });
  }

  private open(list: TaskList | null) {
    return this.dialog.open<ListEditorResult, ListEditorData>(ListEditor, {
      data: { list },
      panelClass: 'focus-dialog',
      backdropClass: 'focus-backdrop',
    }).closed;
  }
}
