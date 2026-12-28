import type { MkvChapterAtom, MkvChapterDisplay, MkvChapterEdition } from '../../shared/types';

/** Immutable edits of the chapter tree. Chapters are addressed by key at any depth. */

export function countChapters(editions: MkvChapterEdition[] | undefined): number {
  const count = (chapters: MkvChapterAtom[]): number => chapters.reduce((sum, chapter) => sum + 1 + count(chapter.children), 0);
  return (editions ?? []).reduce((sum, edition) => sum + count(edition.chapters), 0);
}

export function newDisplay(): MkvChapterDisplay {
  return { key: crypto.randomUUID(), title: '未命名章节', language: 'eng' };
}

export function newChapter(start = '00:00:00.000'): MkvChapterAtom {
  return { key: crypto.randomUUID(), start, end: '', hidden: false, enabled: true, displays: [newDisplay()], children: [] };
}

export function newEdition(isDefault: boolean): MkvChapterEdition {
  return { key: crypto.randomUUID(), sourceIndex: 0, defaultEdition: isDefault, hidden: false, ordered: false, chapters: [newChapter()] };
}

function mapChapters(chapters: MkvChapterAtom[], key: string, change: (chapter: MkvChapterAtom) => MkvChapterAtom): MkvChapterAtom[] {
  return chapters.map((chapter) => (chapter.key === key ? change(chapter) : { ...chapter, children: mapChapters(chapter.children, key, change) }));
}

function withoutChapter(chapters: MkvChapterAtom[], key: string): MkvChapterAtom[] {
  return chapters.filter((chapter) => chapter.key !== key).map((chapter) => ({ ...chapter, children: withoutChapter(chapter.children, key) }));
}

export function patchEdition(editions: MkvChapterEdition[], key: string, patch: Partial<MkvChapterEdition>): MkvChapterEdition[] {
  return editions.map((edition) => (edition.key === key ? { ...edition, ...patch } : edition));
}

export function changeChapter(editions: MkvChapterEdition[], key: string, change: (chapter: MkvChapterAtom) => MkvChapterAtom): MkvChapterEdition[] {
  return editions.map((edition) => ({ ...edition, chapters: mapChapters(edition.chapters, key, change) }));
}

export function removeChapter(editions: MkvChapterEdition[], key: string): MkvChapterEdition[] {
  return editions.map((edition) => ({ ...edition, chapters: withoutChapter(edition.chapters, key) }));
}

export function addChildChapter(chapter: MkvChapterAtom): MkvChapterAtom {
  return { ...chapter, children: [...chapter.children, newChapter(chapter.start)] };
}

export function patchDisplay(chapter: MkvChapterAtom, displayKey: string, patch: Partial<MkvChapterDisplay>): MkvChapterAtom {
  return { ...chapter, displays: chapter.displays.map((display) => (display.key === displayKey ? { ...display, ...patch } : display)) };
}

/** A chapter always keeps at least one title. */
export function removeDisplay(chapter: MkvChapterAtom, displayKey: string): MkvChapterAtom {
  return chapter.displays.length > 1
    ? { ...chapter, displays: chapter.displays.filter((display) => display.key !== displayKey) }
    : chapter;
}
