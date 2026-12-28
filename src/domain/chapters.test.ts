import { describe, expect, it } from 'vitest';
import type { MkvChapterEdition } from '../../shared/types';
import { addChildChapter, changeChapter, countChapters, newChapter, newDisplay, newEdition, patchDisplay, patchEdition, removeChapter, removeDisplay } from './chapters';

function nestedEdition(): MkvChapterEdition {
  const child = { ...newChapter('00:01:00.000'), key: 'child' };
  return { ...newEdition(true), key: 'edition', chapters: [{ ...newChapter(), key: 'parent', children: [child] }] };
}

describe('chapter tree', () => {
  it('counts nested chapters', () => {
    expect(countChapters([nestedEdition()])).toBe(2);
    expect(countChapters(undefined)).toBe(0);
  });

  it('changes and removes a chapter at any depth without touching the input', () => {
    const before = [nestedEdition()];
    const snapshot = structuredClone(before);
    const renamed = changeChapter(before, 'child', (chapter) => ({ ...chapter, start: '00:02:00.000' }));
    expect(renamed[0].chapters[0].children[0].start).toBe('00:02:00.000');
    expect(countChapters(removeChapter(before, 'child'))).toBe(1);
    expect(countChapters(removeChapter(before, 'parent'))).toBe(0);
    expect(before).toEqual(snapshot);
  });

  it('starts a child chapter where its parent starts', () => {
    const parent = newChapter('00:05:00.000');
    expect(addChildChapter(parent).children[0].start).toBe('00:05:00.000');
  });

  it('keeps at least one title per chapter', () => {
    const chapter = newChapter();
    const translated = { ...chapter, displays: [...chapter.displays, newDisplay()] };
    const reduced = removeDisplay(translated, translated.displays[0].key);
    expect(reduced.displays).toHaveLength(1);
    expect(removeDisplay(reduced, reduced.displays[0].key)).toBe(reduced);
  });

  it('patches only the addressed edition and title', () => {
    const [first, second] = [nestedEdition(), { ...nestedEdition(), key: 'other' }];
    expect(patchEdition([first, second], 'other', { hidden: true }).map((edition) => edition.hidden)).toEqual([false, true]);
    const chapter = newChapter();
    expect(patchDisplay(chapter, chapter.displays[0].key, { title: '片头' }).displays[0].title).toBe('片头');
  });
});
