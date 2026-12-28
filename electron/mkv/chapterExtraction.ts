import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { MediaSourceInfo } from '../../shared/types';
import { runReadingProcess } from './readingProcess';

const MAX_CHAPTER_BYTES = 4 * 1024 * 1024;

const NO_EXTRAS = ['--no-attachments', '--no-track-tags', '--no-global-tags'];
const NO_TRACKS = ['--no-audio', '--no-video', '--no-subtitles', '--no-buttons'];

/** In these files the chapters belong to a track and are gone together with it. */
const OGG = 'Ogg/OGM';

/** Every byte becomes one character, so `decodeTitle` can get the bytes back. */
const SINGLE_BYTES = 'ISO-8859-1';

/** Writes the chapters of a Matroska file to `directory` and returns the path of the XML file. */
export async function extractChapters(mkvextract: string, sourcePath: string, directory: string, signal?: AbortSignal): Promise<string> {
  const chapterFilePath = path.join(directory, 'source-chapters.xml');
  await runReadingProcess(mkvextract, [sourcePath, 'chapters', chapterFilePath], {
    program: 'mkvextract',
    timeoutMessage: '读取章节超时',
    failureMessage: 'mkvextract 章节导出失败',
    signal,
  });
  return chapterFilePath;
}

/** Lets mkvmerge write a file that holds nothing but chapters. */
async function writeMatroskaChapters(mkvmerge: string, matroskaPath: string, args: string[], signal?: AbortSignal): Promise<void> {
  await runReadingProcess(mkvmerge, ['--ui-language', 'en', '--output', matroskaPath, ...args], {
    program: 'mkvmerge',
    timeoutMessage: '读取章节超时',
    failureMessage: 'mkvmerge 章节读取失败',
    successCodes: [0, 1],
    signal,
  });
}

interface ConvertedChapters {
  matroskaPath: string;
  /** Set when the titles are not all UTF-8 and have to pass through this function. */
  decodeTitle?: (title: string) => string;
}

/**
 * MP4 files do not say how their titles are encoded. Programs on Chinese systems also write GBK, which GB18030
 * contains. Each title is judged alone, because a long one that was cut inside a character must not garble the others.
 */
function decodeTitle(title: string): string {
  const bytes = Buffer.from(title, 'latin1');
  try {
    // `stream` leaves out an incomplete character at the end.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

/** mkvextract reads only Matroska, so the chapters of MP4 and other files take a detour through mkvmerge. */
export async function convertChapters(mkvmerge: string, { sourcePath, containerType }: MediaSourceInfo, directory: string, signal?: AbortSignal): Promise<ConvertedChapters> {
  const matroskaPath = path.join(directory, 'chapters.mks');
  const selection = [...NO_EXTRAS, ...(containerType === OGG ? [] : NO_TRACKS)];
  const convert = (charset: string) => writeMatroskaChapters(mkvmerge, matroskaPath, ['--chapter-charset', charset, ...selection, sourcePath], signal);
  try {
    await convert('UTF-8');
    return { matroskaPath };
  } catch (reason) {
    await convert(SINGLE_BYTES).catch(() => { throw reason; });
    return { matroskaPath, decodeTitle };
  }
}

/** Rejects when mkvmerge does not accept the file, which happens with chapters that other programs wrote. */
export async function checkChapterFile(mkvmerge: string, chapterFilePath: string, directory: string, signal?: AbortSignal): Promise<void> {
  await writeMatroskaChapters(mkvmerge, path.join(directory, 'check.mks'), ['--chapters', chapterFilePath], signal);
}

/** mkvextract writes no file when there are no chapters. */
export async function readChapterFile(chapterFilePath: string): Promise<string> {
  const file = await stat(chapterFilePath).catch(() => undefined);
  if (!file) return '';
  if (file.size > MAX_CHAPTER_BYTES) throw new Error('章节 XML 超过 4 MiB 安全限制');
  return readFile(chapterFilePath, 'utf8');
}
