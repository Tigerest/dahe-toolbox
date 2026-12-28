import { expect } from 'vitest';
import { runEngine } from './engines';

export interface ProbedStream {
  codec_type: 'video' | 'audio' | 'subtitle' | 'attachment' | 'data';
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  avg_frame_rate?: string;
  sample_rate?: string;
  channels?: number;
  nb_read_packets?: string;
  tags?: Record<string, string>;
}

export interface ProbedChapter {
  start_time: string;
  end_time: string;
  tags?: Record<string, string>;
}

export interface ProbedMedia {
  /** Comma-separated names of the detected container format. */
  container: string;
  /** Seconds; zero for formats without a duration. */
  duration: number;
  streams: ProbedStream[];
  chapters: ProbedChapter[];
}

/** Reads a finished file with ffprobe, which knows nothing about the app. */
export async function probe(filePath: string): Promise<ProbedMedia> {
  const report = JSON.parse(await runEngine('ffprobe', [
    '-v', 'error', '-count_packets', '-show_format', '-show_streams', '-show_chapters', '-of', 'json', filePath,
  ])) as { format: { format_name: string; duration?: string }; streams: ProbedStream[]; chapters: ProbedChapter[] };
  return {
    container: report.format.format_name,
    duration: Number(report.format.duration ?? 0),
    streams: report.streams,
    chapters: report.chapters,
  };
}

/** Containers and audio frames round lengths a little, so a fifth of a second is accepted. */
export function expectDuration(media: ProbedMedia, seconds: number): void {
  expect(Math.abs(media.duration - seconds), `${media.duration} s instead of ${seconds} s`).toBeLessThan(0.2);
}

/** `['video h264', 'audio aac']` */
export function streamKinds(media: ProbedMedia): string[] {
  return media.streams.map((stream) => `${stream.codec_type} ${stream.codec_name}`);
}

/** A hash of every decoded picture in order: equal lists mean equal pictures. */
export async function pictureHashes(filePath: string): Promise<string[]> {
  const listing = await runEngine('ffmpeg', ['-v', 'error', '-i', filePath, '-map', '0:v:0', '-fps_mode', 'passthrough', '-f', 'framemd5', '-']);
  return listing.split(/\r?\n/).filter((line) => line && !line.startsWith('#')).map((line) => line.slice(line.lastIndexOf(',') + 1).trim());
}

export interface IdentifiedMkv {
  tracks: Array<{
    id: number;
    type: string;
    codec: string;
    properties: { language?: string; language_ietf?: string; track_name?: string; default_track?: boolean; forced_track?: boolean };
  }>;
  attachments: Array<{ id: number; file_name: string; content_type: string; description?: string; size: number }>;
}

/** Reads a finished MKV with mkvmerge, for properties ffprobe does not report. */
export async function identify(filePath: string): Promise<IdentifiedMkv> {
  return JSON.parse(await runEngine('mkvmerge', ['--ui-language', 'en', '-J', filePath])) as IdentifiedMkv;
}
