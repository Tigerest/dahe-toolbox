import { parseTimestamp } from '../../shared/time';
import type { JobContext } from './job';

type ReportProgress = JobContext['reportProgress'];

/** Longest text that can still be the beginning of a `Progress: 100%` split between two reads. */
const PARTIAL_PERCENT_LENGTH = 32;

/**
 * Reads FFmpeg's `-progress` output: `key=value` lines, each report closed by a
 * `progress` line. `duration` is the length of the output in seconds, 0 when unknown.
 */
export function createFfmpegProgressReader(duration: number, reportProgress: ReportProgress): (text: string) => void {
  let unfinishedLine = '';
  let values: Record<string, string> = {};
  let written = 0;

  const reportValues = () => {
    // The time is `N/A` while the encoder finishes its last frames. The position reached before still holds.
    written = parseTimestamp(values.out_time ?? '') ?? written;
    const speed = Number.parseFloat(values.speed ?? '');
    const progress = duration > 0 ? Math.min(100, (written / duration) * 100) : 0;
    reportProgress({
      progress: values.progress === 'end' ? 100 : progress,
      speed: values.speed,
      etaSeconds: duration > 0 && speed > 0 ? Math.max(0, (duration - written) / speed) : undefined,
    });
  };

  return (text) => {
    const lines = (unfinishedLine + text).split(/\r?\n/);
    unfinishedLine = lines.pop() ?? '';
    for (const line of lines) {
      const separator = line.indexOf('=');
      if (separator < 0) continue;
      const key = line.slice(0, separator);
      values[key] = line.slice(separator + 1);
      if (key === 'progress') {
        reportValues();
        values = {};
      }
    }
  };
}

/** Reads the `Progress: 42%` texts of the MKVToolNix programs and reports a value only when it changes. */
export function createPercentReader(reportProgress: ReportProgress): (text: string) => void {
  let unread = '';
  let reported: number | undefined;
  return (text) => {
    unread += text;
    const latest = [...unread.matchAll(/Progress:\s*(\d+)%/gi)].at(-1);
    if (!latest) {
      unread = unread.slice(-PARTIAL_PERCENT_LENGTH);
      return;
    }
    unread = unread.slice(latest.index + latest[0].length);
    const progress = Number(latest[1]);
    if (progress !== reported) reportProgress({ progress });
    reported = progress;
  };
}
