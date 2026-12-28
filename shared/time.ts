import type { TaskParameters } from './types';

const TIMESTAMP = /^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/;

/** Seconds for `[HH:]MM:SS[.mmm]`, or null when the text is not a timestamp. */
export function parseTimestamp(value: string): number | null {
  const match = value.trim().match(TIMESTAMP);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export interface TrimRange {
  start?: number;
  end?: number;
}

/** Reads the trim fields. Blank fields are open ends; bad or reversed ranges throw a message for the user. */
export function parseTrimRange(parameters: Pick<TaskParameters, 'trimStart' | 'trimEnd'>): TrimRange {
  const read = (value: string): number | undefined => {
    if (!value.trim()) return undefined;
    const seconds = parseTimestamp(value);
    if (seconds === null) throw new Error('剪辑时间格式无效，请使用 00:01:30.500。');
    return seconds;
  };
  const start = read(parameters.trimStart);
  const end = read(parameters.trimEnd);
  if (end !== undefined && end <= (start ?? 0)) throw new Error('剪辑终点必须晚于起点。');
  return { start, end };
}

/** Length of the media the task will write, used to turn encoder timestamps into progress. */
export function trimmedDuration(sourceDuration: number, { start = 0, end }: TrimRange): number {
  return Math.max(0, Math.min(end ?? sourceDuration, sourceDuration) - start);
}
