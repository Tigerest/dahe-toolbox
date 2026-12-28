import { ENCODER_FALLBACKS, HARDWARE_ENCODERS } from '../../shared/encoders';
import type { FfmpegCapabilities, HardwareStatus } from '../../shared/ipc';
import { runProcess, type ProcessResult, type RunOptions } from '../process/runProcess';
import { cached } from './cached';
import type { Engines } from './engines';

const LISTING_TIMEOUT_MS = 8000;
const ENCODE_TIMEOUT_MS = 10_000;
const CAPTURE: RunOptions['capture'] = { maxChars: 2 * 1024 * 1024, keep: 'head' };
const MAX_ERROR_LENGTH = 2400;

const VENDORS = [...new Set(HARDWARE_ENCODERS.map((encoder) => encoder.vendor))];

function encoderNames(listing: string): string[] {
  return [...listing.matchAll(/^\s*[VASFSXBD.]{6}\s+([^\s]+)/gm)]
    .map((match) => match[1])
    .filter((name) => name !== '=');
}

function failureReason(result: ProcessResult): string | undefined {
  return result.failure === 'timeout' ? '检测超时' : result.error;
}

/** Finds out which encoders the detected FFmpeg contains and which hardware encoders really start on this machine. */
export function createCapabilityDetector(
  engines: Pick<Engines, 'detect'>,
  run: typeof runProcess = runProcess,
): (refresh?: boolean) => Promise<FfmpegCapabilities> {
  const tryEncoder = async (ffmpeg: string, encoder: string): Promise<HardwareStatus> => {
    const result = await run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error',
      // Small frames can be rejected by otherwise healthy hardware encoders.
      '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1',
      '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-',
    ], { timeoutMs: ENCODE_TIMEOUT_MS, capture: CAPTURE });
    if (result.code === 0) return { compiled: true, available: true };
    const message = [failureReason(result), result.stderr || result.stdout].filter(Boolean).join('\n').trim();
    return { compiled: true, available: false, error: message.slice(0, MAX_ERROR_LENGTH) || '硬件初始化失败' };
  };

  /** The encoders of one vendor share a device, so they are tried one after the other. */
  const checkVendor = async (ffmpeg: string, vendor: string, compiled: ReadonlySet<string>): Promise<Array<[string, HardwareStatus]>> => {
    const results: Array<[string, HardwareStatus]> = [];
    for (const { id } of HARDWARE_ENCODERS.filter((encoder) => encoder.vendor === vendor)) {
      results.push([id, compiled.has(id)
        ? await tryEncoder(ffmpeg, id)
        : { compiled: false, available: false, error: '当前 FFmpeg 构建未包含此编码器' }]);
    }
    return results;
  };

  const inspectFfmpeg = cached(async (): Promise<FfmpegCapabilities> => {
    const ffmpeg = await engines.detect('ffmpeg');
    if (ffmpeg.state !== 'ready' || !ffmpeg.path) {
      return { state: 'missing', encoders: [], hardware: {}, error: ffmpeg.error ?? '未检测到 FFmpeg' };
    }
    const executable = ffmpeg.path;
    const listing = await run(executable, ['-hide_banner', '-encoders'], { timeoutMs: LISTING_TIMEOUT_MS, capture: CAPTURE });
    if (listing.code !== 0) {
      return { state: 'error', encoders: [], hardware: {}, error: failureReason(listing) ?? listing.stderr };
    }
    const encoders = encoderNames(`${listing.stdout}\n${listing.stderr}`);
    const compiled = new Set(encoders);
    const hardware = await Promise.all(VENDORS.map((vendor) => checkVendor(executable, vendor, compiled)));
    return {
      state: 'ready',
      path: executable,
      encoders,
      hardware: Object.fromEntries(hardware.flat()),
      fallbacks: ENCODER_FALLBACKS,
    };
  });

  return async (refresh = false) => {
    if (refresh) await engines.detect('ffmpeg', true);
    return inspectFfmpeg(refresh);
  };
}
