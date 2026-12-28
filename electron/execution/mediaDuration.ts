import { createLimiter } from '../process/limit';
import { runProcess } from '../process/runProcess';

const PROBE_TIMEOUT_MS = 5000;
const MAX_PARALLEL_PROBES = 8;

/** Length in seconds: 0 when it is not known, undefined when ffprobe cannot read the file at all. */
type MediaDuration = number | undefined;

async function probeDuration(ffprobe: string, sourcePath: string, signal: AbortSignal): Promise<MediaDuration> {
  const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', sourcePath];
  const { code, failure, stdout } = await runProcess(ffprobe, args, { timeoutMs: PROBE_TIMEOUT_MS, signal });
  const unreadable = failure === undefined && code !== 0;
  return unreadable ? undefined : Number.parseFloat(stdout) || 0;
}

/** An end that no gap between two packets exceeds. It must be given: without one, FFmpeg 9.0.1's ffprobe sometimes prints nothing. */
const CHECKED_SECONDS = 24 * 3600;

async function probeStartTime(ffprobe: string, sourcePath: string, signal: AbortSignal): Promise<number> {
  const args = ['-v', 'error', '-show_entries', 'format=start_time', '-of', 'default=noprint_wrappers=1:nokey=1', sourcePath];
  const { stdout } = await runProcess(ffprobe, args, { timeoutMs: PROBE_TIMEOUT_MS, signal });
  return Number.parseFloat(stdout) || 0;
}

/**
 * Whether there is anything after `start`. The length in a header, or the one ffprobe estimates for raw
 * AAC and some MP3 files, can be far too short, so this looks at the packets. In doubt the answer is yes.
 */
export async function continuesAfter(ffprobe: string, sourcePath: string, start: number, signal: AbortSignal): Promise<boolean> {
  // FFmpeg counts `-ss` from the first timestamp of the file, which recordings do not begin at zero; ffprobe does not.
  const from = start + await probeStartTime(ffprobe, sourcePath, signal);
  const args = ['-v', 'error', '-read_intervals', `${from}%${from + CHECKED_SECONDS}`, '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', sourcePath];
  const { code, stdout } = await runProcess(ffprobe, args, { timeoutMs: PROBE_TIMEOUT_MS, signal });
  return code !== 0 || stdout.split(/\r?\n/).some((time) => Number.parseFloat(time) > from);
}

export async function probeDurations(ffprobe: string | undefined, sources: string[], signal: AbortSignal): Promise<MediaDuration[]> {
  if (!ffprobe) return sources.map(() => 0);
  const limit = createLimiter(MAX_PARALLEL_PROBES);
  return Promise.all(sources.map((source) => limit(() => probeDuration(ffprobe, source, signal))));
}
