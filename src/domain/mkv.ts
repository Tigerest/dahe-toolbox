import type {
  MediaSourceInfo,
  MediaTask,
  MediaTrackType,
  MkvAttachmentOption,
  MkvChapterAtom,
  MkvChapterEdition,
  MkvTrackOption,
} from './types';

const extensionByCodec: Array<[RegExp, string]> = [
  [/V_MPEG4\/ISO\/AVC|AVC|H\.264/i, 'h264'],
  [/V_MPEGH\/ISO\/HEVC|HEVC|H\.265/i, 'h265'],
  [/V_AV1|AV1/i, 'ivf'],
  [/V_VP9|VP9/i, 'ivf'],
  [/A_AAC|AAC/i, 'aac'],
  [/A_EAC3|E-?AC-?3/i, 'eac3'],
  [/A_AC3|AC-?3/i, 'ac3'],
  [/A_DTS|DTS/i, 'dts'],
  [/A_FLAC|FLAC/i, 'flac'],
  [/A_OPUS|OPUS/i, 'opus'],
  [/A_VORBIS|VORBIS/i, 'ogg'],
  [/A_MPEG\/L3|MP3/i, 'mp3'],
  [/A_PCM|PCM/i, 'wav'],
  [/S_TEXT\/UTF8|SubRip|SRT/i, 'srt'],
  [/S_TEXT\/ASS|ASS/i, 'ass'],
  [/S_TEXT\/SSA|SSA/i, 'ssa'],
  [/S_TEXT\/WEBVTT|WEBVTT/i, 'vtt'],
  [/S_HDMV\/PGS|PGS/i, 'sup'],
  [/S_VOBSUB|VobSub/i, 'idx'],
];

function pathParts(filePath: string) {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const directory = slash >= 0 ? filePath.slice(0, slash) : '';
  const filename = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = filename.lastIndexOf('.');
  return {
    directory,
    basename: dot > 0 ? filename.slice(0, dot) : filename,
    separator: filePath.includes('\\') ? '\\' : '/',
  };
}

function safeName(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 80);
}

export function extractionExtension(codecId: string, codec: string, type: MediaTrackType): string {
  const combined = `${codecId} ${codec}`;
  return extensionByCodec.find(([pattern]) => pattern.test(combined))?.[1]
    ?? (type === 'subtitles' ? 'sub' : type === 'audio' ? 'mka' : type === 'video' ? 'mkv' : 'bin');
}

export function extractionOutputPath(sourcePath: string, outputDirectory: string, track: MediaSourceInfo['tracks'][number]): string {
  const source = pathParts(sourcePath);
  const directory = outputDirectory || source.directory;
  const language = safeName(track.languageIetf || track.language || 'und') || 'und';
  const trackName = safeName(track.name);
  const suffix = trackName ? `_${trackName}` : '';
  const extension = extractionExtension(track.codecId, track.codec, track.type);
  const filename = `${source.basename}_track-${track.id}_${language}${suffix}.${extension}`;
  return directory ? `${directory.replace(/[\\/]$/, '')}${source.separator}${filename}` : filename;
}

export function createTrackOptions(task: MediaTask, sourceInfo: MediaSourceInfo[]): MkvTrackOption[] {
  return sourceInfo.flatMap((source, sourceIndex) => source.tracks.map((track) => {
    const selected = task.featureId === 'mkv-workshop'
      || (task.presetId === 'extract-audio-all' && track.type === 'audio')
      || (task.presetId === 'extract-subtitle-all' && track.type === 'subtitles');
    return {
      ...track,
      key: `${sourceIndex}:${track.id}`,
      sourceIndex,
      selected,
      outputPath: task.featureId === 'track-extract'
        ? extractionOutputPath(source.sourcePath, task.outputDirectory, track)
        : undefined,
    };
  }));
}

function prefixedChapter(chapter: MkvChapterAtom, prefix: string): MkvChapterAtom {
  const key = `${prefix}:${chapter.key}`;
  return {
    ...chapter,
    key,
    displays: chapter.displays.map((display, index) => ({ ...display, key: `${key}:display:${index}` })),
    children: chapter.children.map((child, index) => prefixedChapter(child, `${key}:child:${index}`)),
  };
}

export function createAttachmentOptions(sourceInfo: MediaSourceInfo[]): MkvAttachmentOption[] {
  return sourceInfo.flatMap((source, sourceIndex) => source.attachments.map((attachment) => ({
    ...attachment,
    key: `${sourceIndex}:${attachment.id}`,
    sourceIndex,
    selected: true,
    isNew: false,
    originalFileName: attachment.fileName,
    originalContentType: attachment.contentType,
    originalDescription: attachment.description ?? '',
  })));
}

export function createChapterEditions(sourceInfo: MediaSourceInfo[]): MkvChapterEdition[] {
  return sourceInfo.flatMap((source, sourceIndex) => source.chapterEditions.map((edition, editionIndex) => ({
    ...edition,
    key: `${sourceIndex}:edition:${editionIndex}`,
    sourceIndex,
    chapters: edition.chapters.map((chapter, chapterIndex) => prefixedChapter(chapter, `${sourceIndex}:edition:${editionIndex}:chapter:${chapterIndex}`)),
  })));
}

export function countChapterAtoms(editions: MkvChapterEdition[] | undefined): number {
  const count = (chapters: MkvChapterAtom[]): number => chapters.reduce((sum, chapter) => sum + 1 + count(chapter.children), 0);
  return (editions ?? []).reduce((sum, edition) => sum + count(edition.chapters), 0);
}

const mimeByExtension: Record<string, string> = {
  ttf: 'font/ttf', otf: 'font/otf', ttc: 'font/collection', woff: 'font/woff', woff2: 'font/woff2',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  xml: 'application/xml', json: 'application/json', txt: 'text/plain', cue: 'application/x-cue',
};

export function inferAttachmentMime(filePath: string): string {
  const extension = filePath.slice(Math.max(filePath.lastIndexOf('.'), 0) + 1).toLowerCase();
  return mimeByExtension[extension] ?? 'application/octet-stream';
}

export function createNewAttachmentOption(filePath: string, size = 0): MkvAttachmentOption {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const fileName = filePath.slice(slash + 1) || 'attachment.bin';
  return {
    id: -1,
    key: `new:${globalThis.crypto.randomUUID()}`,
    sourceIndex: -1,
    selected: true,
    isNew: true,
    externalPath: filePath,
    fileName,
    contentType: inferAttachmentMime(filePath),
    size,
    description: '',
    originalFileName: fileName,
    originalContentType: inferAttachmentMime(filePath),
    originalDescription: '',
  };
}

export function selectedTrackCount(task: MediaTask): number {
  return task.trackOptions?.filter((track) => track.selected).length ?? 0;
}

export function isMkvToolTask(task: MediaTask): boolean {
  return task.engine === 'mkvmerge' || task.engine === 'mkvextract';
}
