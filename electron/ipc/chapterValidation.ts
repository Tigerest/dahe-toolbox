import { LIMITS } from '../../shared/limits';
import { isBoolean, isIntegerWithin, isListOf, isOptional, isRecord, isText } from './predicates';

const MAX_EDITION_KEY_LENGTH = 500;
const MAX_CHAPTER_KEY_LENGTH = 1000;
const MAX_DISPLAY_KEY_LENGTH = 1200;
const MAX_TIMESTAMP_LENGTH = 40;
const MAX_LANGUAGE_LENGTH = 40;
const MAX_COUNTRY_LENGTH = 8;

function isDisplay(value: unknown): boolean {
  return isRecord(value)
    && isText(value.key, MAX_DISPLAY_KEY_LENGTH)
    && isText(value.title, LIMITS.chapterTitleLength)
    && isText(value.language, MAX_LANGUAGE_LENGTH)
    && isOptional(value.languageIetf, (language) => isText(language, MAX_LANGUAGE_LENGTH))
    && isOptional(value.country, (country) => isText(country, MAX_COUNTRY_LENGTH));
}

/** Checks one chapter. Its children are only checked to be a list, so the caller can walk the tree without recursion. */
function isChapter(value: unknown): value is { children: unknown[] } {
  return isRecord(value)
    && isText(value.key, MAX_CHAPTER_KEY_LENGTH)
    && isOptional(value.uid, isText)
    && isText(value.start, MAX_TIMESTAMP_LENGTH)
    && isOptional(value.end, (end) => isText(end, MAX_TIMESTAMP_LENGTH))
    && isBoolean(value.hidden)
    && isBoolean(value.enabled)
    && isListOf(value.displays, LIMITS.chapterDisplays, isDisplay)
    && value.displays.length > 0
    && isListOf(value.children, LIMITS.chapterChildren, () => true);
}

function isEdition(value: unknown, sourceCount: number): value is { chapters: unknown[] } {
  return isRecord(value)
    && isText(value.key, MAX_EDITION_KEY_LENGTH)
    && isIntegerWithin(value.sourceIndex, 0, sourceCount - 1)
    && isOptional(value.uid, isText)
    && isBoolean(value.defaultEdition)
    && isBoolean(value.hidden)
    && isBoolean(value.ordered)
    && Array.isArray(value.chapters);
}

function areChapterTrees(roots: unknown[]): boolean {
  const pending = roots.map((chapter) => ({ chapter, depth: 0 }));
  // The list grows while it is read, so its length is also the number of chapters found so far.
  for (const { chapter, depth } of pending) {
    if (pending.length > LIMITS.chapterAtoms || depth > LIMITS.chapterDepth || !isChapter(chapter)) return false;
    pending.push(...chapter.children.map((child) => ({ chapter: child, depth: depth + 1 })));
  }
  return true;
}

export function areChapterEditions(value: unknown, sourceCount: number): boolean {
  if (!isListOf(value, LIMITS.chapterEditions, () => true)) return false;
  const editions = value.filter((edition) => isEdition(edition, sourceCount));
  return editions.length === value.length && areChapterTrees(editions.flatMap((edition) => edition.chapters));
}
