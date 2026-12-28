import { LIMITS } from '../../shared/limits';
import type { MediaAttachmentInfo, MediaSourceInfo, MediaTrackInfo, MediaTrackType } from '../../shared/types';
import { asBoolean, asList, asNumber, asRecord, asText } from './untyped';

const MAX_ATTACHMENTS = 1000;
const TRACK_TYPES: ReadonlySet<unknown> = new Set<MediaTrackType>(['video', 'audio', 'subtitles', 'buttons']);

function isTrackType(value: unknown): value is MediaTrackType {
  return TRACK_TYPES.has(value);
}

function isId(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

function parseTrack(value: unknown): MediaTrackInfo[] {
  const track = asRecord(value);
  const properties = asRecord(track.properties);
  if (!isId(track.id)) return [];
  return [{
    id: track.id,
    type: isTrackType(track.type) ? track.type : 'unknown',
    codec: asText(track.codec, '未知编码'),
    codecId: asText(properties.codec_id),
    language: asText(properties.language) || 'und',
    languageIetf: asText(properties.language_ietf) || undefined,
    name: asText(properties.track_name),
    defaultTrack: asBoolean(properties.default_track, false),
    forcedTrack: asBoolean(properties.forced_track, false),
    enabledTrack: asBoolean(properties.enabled_track, true),
    pixelDimensions: asText(properties.pixel_dimensions) || undefined,
    displayDimensions: asText(properties.display_dimensions) || undefined,
    audioChannels: asNumber(properties.audio_channels),
    audioSamplingFrequency: asNumber(properties.audio_sampling_frequency),
  }];
}

function parseAttachment(value: unknown): MediaAttachmentInfo[] {
  const attachment = asRecord(value);
  const { uid } = asRecord(attachment.properties);
  if (!isId(attachment.id)) return [];
  return [{
    id: attachment.id,
    uid: asText(typeof uid === 'number' ? String(uid) : uid) || undefined,
    fileName: asText(attachment.file_name, `attachment-${attachment.id}`),
    contentType: asText(attachment.content_type, 'application/octet-stream'),
    size: asNumber(attachment.size) ?? 0,
    description: asText(attachment.description) || undefined,
  }];
}

/** Turns the output of `mkvmerge --identify` into the app's media information. Chapters are only counted there. */
export function parseIdentification(value: unknown, sourcePath: string): MediaSourceInfo {
  const root = asRecord(value);
  const container = asRecord(root.container);
  if (container.recognized === false) throw new Error('MKVToolNix 无法识别该文件格式');
  if (container.supported === false) throw new Error('MKVToolNix 不支持读取该文件');
  const properties = asRecord(container.properties);
  return {
    sourcePath,
    containerType: asText(container.type, '未知容器'),
    title: asText(properties.title) || undefined,
    durationNanoseconds: asNumber(properties.duration),
    dateLocal: asText(properties.date_local) || undefined,
    tracks: asList(root.tracks).slice(0, LIMITS.tracksPerTask).flatMap(parseTrack),
    attachments: asList(root.attachments).slice(0, MAX_ATTACHMENTS).flatMap(parseAttachment),
    chapterEntries: asList(root.chapters).reduce<number>((sum, edition) => sum + (asNumber(asRecord(edition).num_entries) ?? 0), 0),
    chapterEditions: [],
  };
}
