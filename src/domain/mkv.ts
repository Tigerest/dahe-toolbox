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

/** Append inspected track sources while retaining every existing resource edit. */
export function appendTrackSources(task: MediaTask, candidates: MediaSourceInfo[]): MediaTask {
  if (task.engine !== 'mkvmerge' || task.inspectionStatus !== 'ready') throw new Error('请先选择一个已读取完成的 MKV 封装任务。');
  if (task.sourceInfo?.length !== task.sources.length) throw new Error('当前输入信息不完整，请重新读取后添加轨道。');
  const key = (value: string) => value.replaceAll('/', '\\').toLocaleLowerCase();
  const seen = new Set(task.sources.map(key));
  const additions = candidates.filter((source) => {
    if (seen.has(key(source.sourcePath))) return false;
    seen.add(key(source.sourcePath));
    if (!source.tracks.length) throw new Error(`“${source.sourcePath}”中没有可添加的媒体轨道。`);
    return true;
  });
  if (!additions.length) return task;
  const offset = task.sources.length;
  const newTracks = createTrackOptions(task, additions).map((track) => ({ ...track, sourceIndex: track.sourceIndex + offset, key: `${track.sourceIndex + offset}:${track.id}`, selected: true }));
  // Track import does not implicitly enable attachments or chapters from the new files.
  const newAttachments = createAttachmentOptions(additions).map((attachment) => ({ ...attachment, sourceIndex: attachment.sourceIndex + offset, key: `${attachment.sourceIndex + offset}:${attachment.id}`, selected: false }));
  const trackOptions = [...(task.trackOptions ?? []), ...newTracks];
  const attachmentOptions = [...(task.attachmentOptions ?? []), ...newAttachments];
  if (offset + additions.length > 200 || trackOptions.length > 1000 || attachmentOptions.length > 2000) throw new Error('添加后超过单个任务的输入或轨道数量限制，请分为多个任务。');
  return { ...task, sources: [...task.sources, ...additions.map((source) => source.sourcePath)], sourceInfo: [...task.sourceInfo, ...additions], trackOptions, attachmentOptions };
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
