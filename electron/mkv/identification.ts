import type { MediaSourceInfo, MkvChapterAtom, MkvChapterEdition } from '../../shared/types';
import { withTemporaryDirectory } from '../process/temporaryDirectory';
import { convertChapters, extractChapters, readChapterFile } from './chapterExtraction';
import { parseChapterXml } from './chapterXml';
import { parseIdentification } from './identificationJson';
import { runReadingProcess } from './readingProcess';

/** WebM files are reported under this name as well. */
const MATROSKA = 'Matroska';

interface InspectionTools {
  mkvmerge: string;
  mkvextract?: string;
}

async function identify(mkvmerge: string, sourcePath: string, signal?: AbortSignal): Promise<MediaSourceInfo> {
  const json = await runReadingProcess(mkvmerge, ['--ui-language', 'en', '--identification-format', 'json', '--identify', sourcePath], {
    program: 'mkvmerge',
    timeoutMessage: '读取媒体轨道超时',
    failureMessage: 'mkvmerge 识别失败',
    signal,
  });
  let identification: unknown;
  try {
    identification = JSON.parse(json);
  } catch {
    throw new Error('无法解析 mkvmerge 返回的媒体信息');
  }
  return parseIdentification(identification, sourcePath);
}

function withDecodedTitles(chapters: MkvChapterAtom[], decodeTitle: (title: string) => string): MkvChapterAtom[] {
  return chapters.map((chapter) => ({
    ...chapter,
    displays: chapter.displays.map((display) => ({ ...display, title: decodeTitle(display.title) })),
    children: withDecodedTitles(chapter.children, decodeTitle),
  }));
}

async function readChapters(tools: Required<InspectionTools>, source: MediaSourceInfo, signal?: AbortSignal): Promise<MkvChapterEdition[]> {
  return withTemporaryDirectory(async (directory) => {
    const { matroskaPath, decodeTitle } = source.containerType === MATROSKA
      ? { matroskaPath: source.sourcePath, decodeTitle: undefined }
      : await convertChapters(tools.mkvmerge, source, directory, signal);
    const editions = parseChapterXml(await readChapterFile(await extractChapters(tools.mkvextract, matroskaPath, directory, signal)));
    return decodeTitle ? editions.map((edition) => ({ ...edition, chapters: withDecodedTitles(edition.chapters, decodeTitle) })) : editions;
  });
}

function countChapters(chapters: MkvChapterAtom[]): number {
  return chapters.reduce((sum, chapter) => sum + 1 + countChapters(chapter.children), 0);
}

/** Reads tracks, attachments and, when mkvextract is given, the chapters of a media file. */
export async function inspectMedia(
  { mkvmerge, mkvextract }: InspectionTools,
  sourcePath: string,
  signal?: AbortSignal,
): Promise<MediaSourceInfo> {
  const info = await identify(mkvmerge, sourcePath, signal);
  if (!mkvextract || info.chapterEntries === 0) return info;
  const chapterEditions = await readChapters({ mkvmerge, mkvextract }, info, signal);
  return { ...info, chapterEntries: countChapters(chapterEditions.flatMap((edition) => edition.chapters)), chapterEditions };
}
