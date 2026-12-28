import { LIMITS } from '../limits';
import type { ExecutionTask, MediaTrackType, MkvAttachmentOption, MkvTrackSelection } from '../types';

const LANGUAGE_TAG = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const MIME_TYPE = /^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$/;

const TRACK_SELECTORS: Array<{ type: MediaTrackType; include: string; exclude: string }> = [
  { type: 'video', include: '--video-tracks', exclude: '--no-video' },
  { type: 'audio', include: '--audio-tracks', exclude: '--no-audio' },
  { type: 'subtitles', include: '--subtitle-tracks', exclude: '--no-subtitles' },
  { type: 'buttons', include: '--button-tracks', exclude: '--no-buttons' },
];

export function languageTag(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  return trimmed.length <= LIMITS.languageTagLength && LANGUAGE_TAG.test(trimmed) ? trimmed : fallback;
}

export function attachmentMimeType(value: string): string {
  const trimmed = value.trim();
  return MIME_TYPE.test(trimmed) ? trimmed.slice(0, LIMITS.mimeTypeLength) : 'application/octet-stream';
}

/** Name, description and type flags. mkvmerge and mkvpropedit spell them the same way. */
export function attachmentMetadataArgs(attachment: MkvAttachmentOption): string[] {
  return [
    '--attachment-name', attachment.fileName.slice(0, LIMITS.attachmentNameLength),
    '--attachment-description', (attachment.description ?? '').slice(0, LIMITS.attachmentDescriptionLength),
    '--attachment-mime-type', attachmentMimeType(attachment.contentType),
  ];
}

/** True when a copied attachment was renamed or re-described and needs mkvpropedit after muxing. */
export function attachmentMetadataChanged(attachment: MkvAttachmentOption): boolean {
  return !attachment.isNew && !attachment.replacementPath && (
    attachment.fileName !== attachment.originalFileName
    || attachment.contentType !== attachment.originalContentType
    || (attachment.description ?? '') !== attachment.originalDescription
  );
}

function attachedFileArgs(attachment: MkvAttachmentOption): string[] {
  const filePath = attachment.isNew ? attachment.externalPath : attachment.replacementPath;
  if (!filePath) throw new Error(`附件“${attachment.fileName}”缺少源文件路径`);
  return [...attachmentMetadataArgs(attachment), '--attach-file', filePath];
}

function trackArgs(tracks: MkvTrackSelection[]): string[] {
  const selection = TRACK_SELECTORS.flatMap(({ type, include, exclude }) => {
    const candidates = tracks.filter((track) => track.type === type);
    if (!candidates.length) return [];
    const ids = candidates.filter((track) => track.selected).map((track) => track.id);
    return ids.length ? [include, ids.join(',')] : [exclude];
  });
  // The full tag tells zh-Hans from zh-Hant, which the older three-letter code cannot.
  const metadata = tracks.filter((track) => track.selected).flatMap((track) => [
    '--language', `${track.id}:${languageTag(track.languageIetf, languageTag(track.language, 'und'))}`,
    '--track-name', `${track.id}:${track.name.slice(0, LIMITS.trackNameLength)}`,
    '--default-track-flag', `${track.id}:${track.defaultTrack ? '1' : '0'}`,
    '--forced-display-flag', `${track.id}:${track.forcedTrack ? '1' : '0'}`,
  ]);
  return [...selection, ...metadata];
}

function copiedAttachmentArgs(attachments: MkvAttachmentOption[]): string[] {
  if (!attachments.length) return [];
  const ids = attachments.filter((attachment) => attachment.selected && !attachment.replacementPath).map((attachment) => attachment.id);
  return ids.length ? ['--attachments', ids.join(',')] : ['--no-attachments'];
}

export function buildMkvmergeArgs(task: ExecutionTask, chapterFilePath?: string): string[] {
  const tracks = task.trackOptions ?? [];
  const attachments = task.attachmentOptions ?? [];
  return [
    '--ui-language', 'en',
    '--output', task.outputPath,
    ...(task.chapterEditions?.length && chapterFilePath ? ['--chapters', chapterFilePath] : []),
    ...attachments.filter((item) => item.selected && (item.isNew || item.replacementPath)).flatMap(attachedFileArgs),
    ...task.sources.flatMap((source, sourceIndex) => [
      ...trackArgs(tracks.filter((track) => track.sourceIndex === sourceIndex)),
      ...copiedAttachmentArgs(attachments.filter((item) => !item.isNew && item.sourceIndex === sourceIndex)),
      // Edited chapters are written from the XML file, so the originals must not be copied as well.
      ...(task.chapterEditions !== undefined ? ['--no-chapters'] : []),
      source,
    ]),
  ];
}

export function buildMkvextractArgs(task: ExecutionTask): string[] {
  if (task.sources.length !== 1) throw new Error('单个提取任务只能包含一个 MKV 输入文件');
  const selected = (task.trackOptions ?? []).filter((track) => track.selected);
  if (!selected.length) throw new Error('请至少选择一条要提取的轨道');
  if (selected.some((track) => track.sourceIndex !== 0 || !track.outputPath)) throw new Error('提取轨道配置不完整');
  return [task.sources[0], 'tracks', ...selected.map((track) => `${track.id}:${track.outputPath}`)];
}
