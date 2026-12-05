import { COMMON_ICON_COUNT, HABIT_ICONS, LIST_ICONS, TASK_ICONS, iconChoices, suggestIcon } from './icons';

describe('suggestIcon', () => {
  it('recognises German and English words, including longer forms', () => {
    expect(suggestIcon('Einkaufen')).toBe('🛒');
    expect(suggestIcon('Einkaufsliste')).toBe('🛒');
    expect(suggestIcon('Groceries')).toBe('🛒');
    expect(suggestIcon('Wasser trinken')).toBe('💧');
    expect(suggestIcon('Read 20 pages')).toBe('📖');
    expect(suggestIcon('Buch lesen')).toBe('📖');
    expect(suggestIcon('Joggen')).toBe('🏃');
    expect(suggestIcon('Zähne putzen')).toBe('🦷');
    expect(suggestIcon('Zaehne putzen')).toBe('🦷'); // ae spelling
    expect(suggestIcon('Geburtstagsgeschenk Mama')).toBe('🎁');
    expect(suggestIcon('Steuererklärung')).toBe('🧾');
  });

  it('prefers the more specific meaning', () => {
    expect(suggestIcon('Water the plants')).toBe('🪴');
    expect(suggestIcon('Gassi gehen')).toBe('🐕');
    expect(suggestIcon('Einkaufen gehen')).toBe('🛒');
    expect(suggestIcon('Workout')).toBe('🏋️');
  });

  it('needs a word start and leaves unknown text alone', () => {
    expect(suggestIcon('')).toBeNull();
    expect(suggestIcon('Xylophon')).toBeNull();
    expect(suggestIcon('Unique idea')).toBe('💡'); // "uni" alone doesn't match "unique"
    expect(suggestIcon('Steam')).toBeNull(); // "tea" must be the whole word
  });
});

describe('iconChoices', () => {
  it('collapsed: one row of the most used, with the guess and selection up front', () => {
    expect(iconChoices(LIST_ICONS, false, null, '📋')).toEqual(LIST_ICONS.slice(0, COMMON_ICON_COUNT));
    const row = iconChoices(LIST_ICONS, false, '🧽', '🎬');
    expect(row).toHaveLength(COMMON_ICON_COUNT);
    expect(row.slice(0, 2)).toEqual(['🧽', '🎬']);
  });

  it('expanded: the whole set, plus anything outside it up front, nothing twice', () => {
    expect(iconChoices(HABIT_ICONS, true, null, '✅')).toBe(HABIT_ICONS);
    expect(iconChoices(HABIT_ICONS, true, '🦄', '🦄')).toEqual(['🦄', ...HABIT_ICONS]);
  });

  it('has no duplicates in the sets', () => {
    for (const set of [HABIT_ICONS, LIST_ICONS, TASK_ICONS]) expect(new Set(set).size).toBe(set.length);
    expect(LIST_ICONS).toContain('🧹');
  });
});