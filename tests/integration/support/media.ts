import { rm, writeFile } from 'node:fs/promises';
import { runEngine } from './engines';

const quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
const picture = 'testsrc2=size=320x180:rate=30';
const tone = (frequency: number): string => `sine=frequency=${frequency}:sample_rate=48000`;
const subRip = (text: string): string => `1\n00:00:00,100 --> 00:00:01,500\n${text}\n`;

/** An H.264 + AAC clip. The container follows from the file extension. */
export async function makeClip(target: string, seconds: number): Promise<void> {
  await runEngine('ffmpeg', [
    ...quiet,
    '-f', 'lavfi', '-i', picture, '-f', 'lavfi', '-i', tone(440),
    '-t', String(seconds), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac',
    target,
  ]);
}

/** Tracks of `makeEpisode`, by track name. */
export const EPISODE_TRACKS = {
  mainAudio: 'Original Japanese',
  commentary: 'Commentary',
  subtitles: '简体字幕',
  forcedSubtitles: 'Forced Signs',
} as const;

export const SUBTITLE_TEXTS = { chinese: '简体字幕测试', forced: 'Forced subtitle test' } as const;

/** An MKV with one video, two audio and two subtitle tracks, without chapters or attachments. */
export async function makeEpisode(target: string, seconds: number): Promise<void> {
  const chinese = `${target}.zh.srt`;
  const forced = `${target}.en.srt`;
  await writeFile(chinese, subRip(SUBTITLE_TEXTS.chinese));
  await writeFile(forced, subRip(SUBTITLE_TEXTS.forced));
  await runEngine('ffmpeg', [
    ...quiet,
    '-f', 'lavfi', '-i', picture, '-f', 'lavfi', '-i', tone(440), '-f', 'lavfi', '-i', tone(880), '-i', chinese, '-i', forced,
    '-t', String(seconds), '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s', '-map', '4:s',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', '-c:s', 'srt',
    '-metadata:s:a:0', 'language=jpn', '-metadata:s:a:0', `title=${EPISODE_TRACKS.mainAudio}`,
    '-metadata:s:a:1', 'language=eng', '-metadata:s:a:1', `title=${EPISODE_TRACKS.commentary}`,
    '-metadata:s:s:0', 'language=chi', '-metadata:s:s:0', `title=${EPISODE_TRACKS.subtitles}`,
    '-metadata:s:s:1', 'language=eng', '-metadata:s:s:1', `title=${EPISODE_TRACKS.forcedSubtitles}`,
    '-disposition:a:0', 'default', '-disposition:a:1', '0', '-disposition:s:0', 'default', '-disposition:s:1', 'forced',
    target,
  ]);
  await Promise.all([rm(chinese), rm(forced)]);
}

export interface EmbeddedChapter {
  start: string;
  end?: string;
  title: string;
}

export interface EmbeddedFile {
  name: string;
  description: string;
  mimeType: string;
  content: string | Buffer;
}

function chapterXml(chapters: EmbeddedChapter[]): string {
  const atoms = chapters.map(({ start, end, title }) => [
    '<ChapterAtom>',
    `<ChapterTimeStart>${start}</ChapterTimeStart>`,
    ...(end ? [`<ChapterTimeEnd>${end}</ChapterTimeEnd>`] : []),
    `<ChapterDisplay><ChapterString>${title}</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay>`,
    '</ChapterAtom>',
  ].join(''));
  return `<?xml version="1.0"?><Chapters><EditionEntry><EditionFlagDefault>1</EditionFlagDefault>${atoms.join('')}</EditionEntry></Chapters>`;
}

/** Copies an MKV and adds Chinese chapters and attachments to it with mkvmerge. */
export async function addResources(
  source: string,
  target: string,
  { chapters = [], attachments = [] }: { chapters?: EmbeddedChapter[]; attachments?: EmbeddedFile[] },
): Promise<void> {
  const chapterFile = `${target}.chapters.xml`;
  const attached = attachments.map((attachment, index) => ({ ...attachment, path: `${target}.attachment-${index}` }));
  await Promise.all([
    writeFile(chapterFile, chapterXml(chapters)),
    ...attached.map(({ path, content }) => writeFile(path, content)),
  ]);
  await runEngine('mkvmerge', [
    '--ui-language', 'en', '--output', target,
    ...(chapters.length ? ['--chapters', chapterFile] : []),
    ...attached.flatMap(({ name, description, mimeType, path }) => [
      '--attachment-name', name, '--attachment-description', description, '--attachment-mime-type', mimeType, '--attach-file', path,
    ]),
    source,
  ]);
  await Promise.all([chapterFile, ...attached.map(({ path }) => path)].map((file) => rm(file)));
}
