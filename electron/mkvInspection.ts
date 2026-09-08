import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';

export type IdentifiedTrackType = 'video' | 'audio' | 'subtitles' | 'buttons' | 'unknown';

export interface IdentifiedMediaSource {
  sourcePath: string;
  containerType: string;
  title?: string;
  durationNanoseconds?: number;
  dateLocal?: string;
  tracks: Array<{
    id: number;
    type: IdentifiedTrackType;
    codec: string;
    codecId: string;
    language: string;
    languageIetf?: string;
    name: string;
    defaultTrack: boolean;
    forcedTrack: boolean;
    enabledTrack: boolean;
    pixelDimensions?: string;
    displayDimensions?: string;
    audioChannels?: number;
    audioSamplingFrequency?: number;
  }>;
  attachments: Array<{
    id: number;
    uid?: string;
    fileName: string;
    contentType: string;
    size: number;
    description?: string;
  }>;
  chapterEntries: number;
  chapterEditions: IdentifiedChapterEdition[];
}

export interface IdentifiedChapterDisplay {
  key: string;
  title: string;
  language: string;
  languageIetf?: string;
  country?: string;
}

export interface IdentifiedChapterAtom {
  key: string;
  uid?: string;
  start: string;
  end?: string;
  hidden: boolean;
  enabled: boolean;
  displays: IdentifiedChapterDisplay[];
  children: IdentifiedChapterAtom[];
}

export interface IdentifiedChapterEdition {
  key: string;
  sourceIndex: number;
  uid?: string;
  defaultEdition: boolean;
  hidden: boolean;
  ordered: boolean;
  chapters: IdentifiedChapterAtom[];
}

type JsonRecord = Record<string, unknown>;

function object(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
}

function string(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, 1000) : fallback;
}

function scalarString(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 1000) : '';
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function boolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function trackType(value: unknown): IdentifiedTrackType {
  return value === 'video' || value === 'audio' || value === 'subtitles' || value === 'buttons' ? value : 'unknown';
}

export function parseMkvIdentification(value: unknown, sourcePath: string): IdentifiedMediaSource {
  const root = object(value);
  const container = object(root.container);
  const containerProperties = object(container.properties);
  if (container.recognized === false) throw new Error('MKVToolNix 无法识别该文件格式');
  if (container.supported === false) throw new Error('MKVToolNix 不支持读取该文件');

  const tracks = (Array.isArray(root.tracks) ? root.tracks : []).slice(0, 1000).map((entry) => {
    const track = object(entry);
    const properties = object(track.properties);
    const id = number(track.id);
    if (id == null || id < 0 || !Number.isInteger(id)) return null;
    return {
      id,
      type: trackType(track.type),
      codec: string(track.codec, '未知编码'),
      codecId: string(properties.codec_id),
      language: string(properties.language, 'und') || 'und',
      languageIetf: string(properties.language_ietf) || undefined,
      name: string(properties.track_name),
      defaultTrack: boolean(properties.default_track, false),
      forcedTrack: boolean(properties.forced_track, false),
      enabledTrack: boolean(properties.enabled_track, true),
      pixelDimensions: string(properties.pixel_dimensions) || undefined,
      displayDimensions: string(properties.display_dimensions) || undefined,
      audioChannels: number(properties.audio_channels),
      audioSamplingFrequency: number(properties.audio_sampling_frequency),
    };
  }).filter((track): track is NonNullable<typeof track> => track !== null);

  const attachments = (Array.isArray(root.attachments) ? root.attachments : []).slice(0, 1000).map((entry) => {
    const attachment = object(entry);
    const properties = object(attachment.properties);
    const id = number(attachment.id);
    if (id == null || id < 0 || !Number.isInteger(id)) return null;
    return {
      id,
      uid: scalarString(properties.uid) || undefined,
      fileName: string(attachment.file_name, `attachment-${id}`),
      contentType: string(attachment.content_type, 'application/octet-stream'),
      size: number(attachment.size) ?? 0,
      description: string(attachment.description) || undefined,
    };
  }).filter((attachment): attachment is NonNullable<typeof attachment> => attachment !== null);

  const chapters = Array.isArray(root.chapters) ? root.chapters : [];
  const chapterEntries = chapters.reduce((sum, chapter) => sum + (number(object(chapter).num_entries) ?? 0), 0);
  return {
    sourcePath,
    containerType: string(containerProperties.container_type, string(container.type, '未知容器')),
    title: string(containerProperties.title) || undefined,
    durationNanoseconds: number(containerProperties.duration),
    dateLocal: string(containerProperties.date_local) || undefined,
    tracks,
    attachments,
    chapterEntries,
    chapterEditions: [],
  };
}

function array(value: unknown): unknown[] {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

function flag(value: unknown, fallback: boolean): boolean {
  const normalized = string(value).trim().toLowerCase();
  if (normalized === '1' || normalized === 'true') return true;
  if (normalized === '0' || normalized === 'false') return false;
  return fallback;
}

function parseChapterAtom(value: unknown, key: string): IdentifiedChapterAtom {
  const atom = object(value);
  const displays = array(atom.ChapterDisplay).slice(0, 100).map((entry, displayIndex) => {
    const display = object(entry);
    return {
      key: `${key}:display:${displayIndex}`,
      title: string(display.ChapterString, `章节 ${displayIndex + 1}`),
      language: string(array(display.ChapterLanguage)[0], 'eng') || 'eng',
      languageIetf: string(array(display.ChapLanguageIETF)[0]) || undefined,
      country: string(array(display.ChapterCountry)[0]) || undefined,
    };
  });
  return {
    key,
    uid: string(atom.ChapterUID) || undefined,
    start: string(atom.ChapterTimeStart, '00:00:00.000000000'),
    end: string(atom.ChapterTimeEnd) || undefined,
    hidden: flag(atom.ChapterFlagHidden, false),
    enabled: flag(atom.ChapterFlagEnabled, true),
    displays: displays.length ? displays : [{ key: `${key}:display:0`, title: '未命名章节', language: 'eng' }],
    children: array(atom.ChapterAtom).slice(0, 1000).map((child, index) => parseChapterAtom(child, `${key}:child:${index}`)),
  };
}

export function parseChapterXml(xml: string): IdentifiedChapterEdition[] {
  if (!xml.trim()) return [];
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    processEntities: false,
    trimValues: false,
  });
  const root = object(object(parser.parse(xml)).Chapters);
  return array(root.EditionEntry).slice(0, 200).map((entry, editionIndex) => {
    const edition = object(entry);
    const key = `edition:${editionIndex}`;
    return {
      key,
      sourceIndex: 0,
      uid: string(edition.EditionUID) || undefined,
      defaultEdition: flag(edition.EditionFlagDefault, false),
      hidden: flag(edition.EditionFlagHidden, false),
      ordered: flag(edition.EditionFlagOrdered, false),
      chapters: array(edition.ChapterAtom).slice(0, 1000).map((chapter, index) => parseChapterAtom(chapter, `${key}:chapter:${index}`)),
    };
  });
}

function countChapterAtoms(editions: IdentifiedChapterEdition[]): number {
  const count = (atoms: IdentifiedChapterAtom[]): number => atoms.reduce((sum, atom) => sum + 1 + count(atom.children), 0);
  return editions.reduce((sum, edition) => sum + count(edition.chapters), 0);
}

async function extractChapterXml(mkvextract: string, sourcePath: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'dahe-chapters-'));
  const outputPath = path.join(directory, 'chapters.xml');
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(mkvextract, [sourcePath, 'chapters', outputPath], {
        windowsHide: true,
        shell: false,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let stderr = '';
      let settled = false;
      const finish = (action: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        action();
      };
      const timer = setTimeout(() => {
        child.kill();
        finish(() => reject(new Error('读取章节超时')));
      }, 15000);
      child.stderr.on('data', (chunk: Buffer) => { stderr = `${stderr}${chunk.toString('utf8')}`.slice(-128 * 1024); });
      child.once('error', (error) => finish(() => reject(new Error(`无法启动 mkvextract：${error.message}`))));
      child.once('close', (code) => finish(() => code === 0
        ? resolve()
        : reject(new Error((stderr.trim() || `mkvextract 章节导出失败，退出码 ${code ?? 'unknown'}`).slice(0, 2000)))));
    });
    const details = await stat(outputPath);
    if (details.size > 4 * 1024 * 1024) throw new Error('章节 XML 超过 4 MiB 安全限制');
    return await readFile(outputPath, 'utf8');
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function inspectWithMkvmerge(mkvmerge: string, sourcePath: string, mkvextract?: string): Promise<IdentifiedMediaSource> {
  return new Promise((resolve, reject) => {
    const child = spawn(mkvmerge, ['--ui-language', 'en', '--identification-format', 'json', '--identify', sourcePath], {
      windowsHide: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      action();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new Error('读取媒体轨道超时')));
    }, 15000);
    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length <= 4 * 1024 * 1024) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length <= 128 * 1024) stderr += chunk.toString('utf8');
    });
    child.once('error', (error) => finish(() => reject(new Error(`无法启动 mkvmerge：${error.message}`))));
    // `exit` can precede the last stdout chunk, especially on busy Windows hosts.
    child.once('close', (code) => finish(() => {
      if (code !== 0) {
        reject(new Error((stderr.trim() || `mkvmerge 识别失败，退出码 ${code ?? 'unknown'}`).slice(0, 2000)));
        return;
      }
      try {
        const identified = parseMkvIdentification(JSON.parse(stdout), sourcePath);
        if (!mkvextract || identified.chapterEntries === 0) {
          resolve(identified);
          return;
        }
        void extractChapterXml(mkvextract, sourcePath)
          .then((xml) => {
            const chapterEditions = parseChapterXml(xml);
            resolve({ ...identified, chapterEntries: countChapterAtoms(chapterEditions), chapterEditions });
          })
          .catch(reject);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }));
  });
}
