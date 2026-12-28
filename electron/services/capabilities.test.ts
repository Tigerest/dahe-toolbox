import { describe, expect, it, vi } from 'vitest';
import { ENCODER_FALLBACKS } from '../../shared/encoders';
import type { EngineStatus } from '../../shared/ipc';
import type { ProcessResult, runProcess } from '../process/runProcess';
import { createCapabilityDetector } from './capabilities';

const LISTING = [
  'Encoders:',
  ' V..... = Video',
  ' ------',
  ' V....D libx264              libx264 H.264',
  ' V....D h264_nvenc           NVIDIA NVENC H.264 encoder',
  ' V....D hevc_nvenc           NVIDIA NVENC hevc encoder',
  ' V..... h264_qsv             H.264 (Intel Quick Sync Video)',
  ' V....D h264_amf             AMD AMF H.264 Encoder',
  ' A....D aac                  AAC',
].join('\r\n');

const exited = (code: number, stdout = '', stderr = ''): ProcessResult => ({ code, stdout, stderr });
const timedOut: ProcessResult = { code: null, stdout: '', stderr: 'waiting', failure: 'timeout', error: '运行超时' };

function detectorWith(answer: (encoder: string | undefined) => ProcessResult | Promise<ProcessResult>, ffmpeg?: Partial<EngineStatus>) {
  const detect = vi.fn(async (): Promise<EngineStatus> => ({ name: 'ffmpeg', state: 'ready', path: 'C:\\ffmpeg.exe', ...ffmpeg }));
  const run = vi.fn<typeof runProcess>(async (_command, args) => answer(args.includes('-encoders') ? undefined : args[args.indexOf('-c:v') + 1]));
  return { detect, run, capabilities: createCapabilityDetector({ detect }, run) };
}

describe('createCapabilityDetector', () => {
  it('lists the encoders and tries the hardware ones', async () => {
    const { capabilities, run } = detectorWith((encoder) => {
      if (!encoder) return exited(0, LISTING);
      if (encoder === 'hevc_nvenc') return exited(1, '', 'No capable devices found\n');
      if (encoder === 'h264_qsv') return timedOut;
      return encoder === 'h264_amf' ? exited(1) : exited(0);
    });
    const missing = { compiled: false, available: false, error: '当前 FFmpeg 构建未包含此编码器' };
    const result = await capabilities();
    expect(result).toEqual({
      state: 'ready',
      path: 'C:\\ffmpeg.exe',
      encoders: ['libx264', 'h264_nvenc', 'hevc_nvenc', 'h264_qsv', 'h264_amf', 'aac'],
      hardware: {
        h264_nvenc: { compiled: true, available: true },
        hevc_nvenc: { compiled: true, available: false, error: 'No capable devices found' },
        h264_qsv: { compiled: true, available: false, error: '检测超时\nwaiting' },
        hevc_qsv: missing,
        h264_amf: { compiled: true, available: false, error: '硬件初始化失败' },
        hevc_amf: missing,
      },
      fallbacks: ENCODER_FALLBACKS,
    });
    expect(Object.keys(result.hardware)).toEqual(Object.keys(ENCODER_FALLBACKS));
    expect(run).toHaveBeenCalledWith('C:\\ffmpeg.exe', [
      '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1',
      '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-',
    ], expect.objectContaining({ timeoutMs: 10_000 }));
  });

  it('never tries two encoders of one vendor at the same time', async () => {
    const running = new Set<string>();
    let mostAtOnce = 0;
    const everything = `${LISTING}\r\n V..... hevc_qsv  x\r\n V..... hevc_amf  x`;
    const { capabilities } = detectorWith(async (encoder) => {
      if (!encoder) return exited(0, everything);
      const vendor = encoder.split('_')[1];
      expect(running).not.toContain(vendor);
      running.add(vendor);
      mostAtOnce = Math.max(mostAtOnce, running.size);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running.delete(vendor);
      return exited(0);
    });
    await capabilities();
    expect(mostAtOnce).toBe(3);
  });

  it('explains a missing FFmpeg and a failed listing', async () => {
    expect(await detectorWith(() => exited(0), { state: 'missing', path: undefined, error: 'spawn ffmpeg ENOENT' }).capabilities())
      .toEqual({ state: 'missing', encoders: [], hardware: {}, error: 'spawn ffmpeg ENOENT' });
    expect(await detectorWith(() => exited(0), { state: 'missing', path: undefined }).capabilities()).toMatchObject({ error: '未检测到 FFmpeg' });
    expect(await detectorWith(() => exited(1, '', 'bad option')).capabilities()).toEqual({ state: 'error', encoders: [], hardware: {}, error: 'bad option' });
    expect(await detectorWith(() => timedOut).capabilities()).toMatchObject({ state: 'error', error: '检测超时' });
  });

  it('keeps its answer until a refresh, which also detects FFmpeg again', async () => {
    const { capabilities, run, detect } = detectorWith(() => exited(0, LISTING));
    await Promise.all([capabilities(), capabilities()]);
    const processes = run.mock.calls.length;
    await capabilities();
    expect(run).toHaveBeenCalledTimes(processes);
    expect(detect).not.toHaveBeenCalledWith('ffmpeg', true);
    await capabilities(true);
    expect(run).toHaveBeenCalledTimes(processes * 2);
    expect(detect).toHaveBeenCalledWith('ffmpeg', true);
  });
});
