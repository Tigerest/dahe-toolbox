import type { MediaTask, MkvChapterAtom, MkvChapterDisplay } from '../../shared/types';
import { unescapeXml } from '../../shared/xmlText';

/** Repairs of chapters that were saved by versions up to 1.3.0. */

function mapTitles(chapters: MkvChapterAtom[], change: (title: MkvChapterDisplay) => MkvChapterDisplay): MkvChapterAtom[] {
  return chapters.map((chapter) => ({ ...chapter, displays: chapter.displays.map(change), children: mapTitles(chapter.children, change) }));
}

function titlesOf(chapters: MkvChapterAtom[]): MkvChapterDisplay[] {
  return chapters.flatMap((chapter) => [...chapter.displays, ...titlesOf(chapter.children)]);
}

/** The title `A & B` was stored as `A &amp; B`, and an export would write that into the new file. */
function withPlainText(title: MkvChapterDisplay): MkvChapterDisplay {
  return { ...title, title: unescapeXml(title.title) };
}

/** A new language left the IETF tag of the old one in place, and mkvmerge would write the old language. */
function withoutOutdatedTag(title: MkvChapterDisplay, original?: MkvChapterDisplay): MkvChapterDisplay {
  const isOutdated = original?.languageIetf && title.languageIetf === original.languageIetf && title.language !== original.language;
  return isOutdated ? { ...title, languageIetf: undefined } : title;
}

/** The key of a title in the task ends with its key in the source. */
function keyInSource({ key }: MkvChapterDisplay): string {
  return key.slice(Math.max(key.lastIndexOf('edition:'), 0));
}

export function repairSavedChapters(task: MediaTask): MediaTask {
  try {
    const sourceInfo = task.sourceInfo?.map((source) => ({
      ...source,
      chapterEditions: source.chapterEditions.map((edition) => ({ ...edition, chapters: mapTitles(edition.chapters, withPlainText) })),
    }));
    const chapterEditions = task.chapterEditions?.map((edition) => {
      const originals = titlesOf(sourceInfo?.[edition.sourceIndex]?.chapterEditions.flatMap(({ chapters }) => chapters) ?? []);
      const byKey = new Map(originals.map((title) => [keyInSource(title), title]));
      return { ...edition, chapters: mapTitles(edition.chapters, (title) => withoutOutdatedTag(withPlainText(title), byKey.get(keyInSource(title)))) };
    });
    return { ...task, sourceInfo, chapterEditions };
  } catch {
    // The saved chapters are damaged. Reading them again or exporting reports that.
    return task;
  }
}
