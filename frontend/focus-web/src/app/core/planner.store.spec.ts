import { RolloverResult, Task } from './models';
import { isListUrl } from './list.store';
import { insertFocusId, mergeRitual, moveFocusId } from './planner.store';

describe('focus selection', () => {
  // A was ticked off: it stays in the ids (it comes back if reopened) but isn't shown.
  const ids = [1, 2, 3];
  const shown = [2, 3];

  it('reorders by shown positions, keeping hidden ids', () => {
    expect(moveFocusId(ids, shown, 1, 0)).toEqual([3, 2, 1]); // drag C above B: C really moves
    expect(moveFocusId(ids, shown, 0, 0)).toEqual(ids);
  });

  it('inserts at a shown position, not an index into the raw ids', () => {
    expect(insertFocusId(ids, shown, 9, 0)).toEqual([1, 9, 2, 3]); // shown first: [9, 2, 3]
    expect(insertFocusId(ids, shown, 9, 1)).toEqual([1, 2, 9, 3]);
    expect(insertFocusId(ids, shown, 9)).toEqual([1, 2, 3, 9]);
    expect(insertFocusId(ids, shown, 3, 0)).toEqual([1, 3, 2]); // already there: moves
  });
});

describe('mergeRitual', () => {
  const task = (id: number) => ({ id, title: `T${id}` }) as Task;
  const day = { date: '2026-12-04', planned: 3, done: 1 } as RolloverResult['previousDay'];

  it('keeps the returned tasks when a second rollover returns none', () => {
    const first: RolloverResult = { previousDay: day, returnedTasks: [task(1), task(2)], previousDayTaskIds: [1, 2] };
    const again: RolloverResult = { previousDay: day, returnedTasks: [], previousDayTaskIds: [] };
    expect(mergeRitual(first, again)).toEqual(first);
    expect(mergeRitual(null, again)).toBe(again);
  });

  it('adds newly returned tasks without duplicates', () => {
    const first: RolloverResult = { previousDay: day, returnedTasks: [task(1)], previousDayTaskIds: [1] };
    const next: RolloverResult = { previousDay: day, returnedTasks: [task(1), task(2)], previousDayTaskIds: [1, 2] };
    const merged = mergeRitual(first, next);
    expect(merged.returnedTasks.map((t) => t.id)).toEqual([1, 2]);
    expect(merged.previousDayTaskIds).toEqual([1, 2]);
  });
});

describe('isListUrl', () => {
  it('matches the whole id, not a prefix', () => {
    expect(isListUrl('/lists/1', 1)).toBe(true);
    expect(isListUrl('/lists/1?x=2', 1)).toBe(true);
    expect(isListUrl('/lists/12', 1)).toBe(false);
    expect(isListUrl('/', 1)).toBe(false);
  });
});