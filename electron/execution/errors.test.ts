import { describe, expect, it } from 'vitest';
import { assertSucceeded, describeFailure } from './errors';

describe('describeFailure', () => {
  it('shows the last four lines without statistics and component names', () => {
    const log = 'one\n  two\r\n\nthree\nfour\nframe=  12 fps=0.0\n[libx264 @ 000001] broken\nfive\n';
    expect(describeFailure(log, '退出码 1')).toBe('three\nfour\nbroken\nfive');
  });

  it('leaves out what only follows from the error', () => {
    const log = [
      '[h264_nvenc @ 000001f2] No capable devices found',
      '[vost#0:0/h264_nvenc @ 000001f3] [enc:h264_nvenc @ 000001f4] Error while opening encoder',
      '[vf#0:0 @ 000001f5] Error sending frames to consumers: Generic error in an external library',
      '[vf#0:0 @ 000001f5] Task finished with error code: -542398533 (Generic error in an external library)',
      '[vost#0:0/h264_nvenc @ 000001f3] Could not open encoder before EOF',
      '[out#0/mp4 @ 000001f6] Nothing was written into output file, because at least one of its streams received no packets.',
      'frame=    0 fps=0.0 q=0.0 Lsize=       0KiB time=N/A bitrate=N/A speed=N/A',
    ].join('\n');
    expect(describeFailure(log, '退出码 1')).toBe('No capable devices found\nError while opening encoder');
  });

  it('shows the reason instead of a long list of supported values', () => {
    const list = ['48000', '24000', '16000', '12000', '8000'].map((rate) => `[libopus @ 000001f2]   ${rate}`);
    const log = ['[libopus @ 000001f2] Specified sample rate 44100 is not supported by the libopus encoder', '[libopus @ 000001f2] Supported sample rates:', ...list].join('\n');
    expect(describeFailure(log, '退出码 1')).toBe('Specified sample rate 44100 is not supported by the libopus encoder\nSupported sample rates:');
  });

  it('keeps an indented line that gives the reason', () => {
    const log = '[libvpx-vp9 @ 000001f2] Failed to initialize encoder: Invalid parameter\n[libvpx-vp9 @ 000001f2]   Additional information: g_lag_in_frames out of range\n';
    expect(describeFailure(log, '退出码 1')).toBe('Failed to initialize encoder: Invalid parameter\nAdditional information: g_lag_in_frames out of range');
  });

  it('shows follow-up messages when there is nothing else', () => {
    expect(describeFailure('Error opening output files: Invalid argument\n', '退出码 1')).toBe('Error opening output files: Invalid argument');
  });

  it('keeps messages of components', () => {
    expect(describeFailure('[in#0 @ 000001] Error opening input\n', '退出码 1')).toBe('Error opening input');
  });

  it('falls back when the log is empty, and limits the length', () => {
    expect(describeFailure(' \n', '退出码 1')).toBe('退出码 1');
    expect(describeFailure('x'.repeat(5000), '退出码 1')).toHaveLength(4000);
  });
});

describe('assertSucceeded', () => {
  const streams = { stdout: '', stderr: '' };

  it('accepts only the listed exit codes', () => {
    expect(() => assertSucceeded({ code: 1, ...streams }, { program: 'mkvmerge', log: '', successCodes: [0, 1] })).not.toThrow();
    expect(() => assertSucceeded({ code: 1, ...streams }, { program: 'mkvextract', log: '', successCodes: [0] })).toThrow('mkvextract 退出码 1');
    expect(() => assertSucceeded({ code: null, ...streams }, { program: 'FFmpeg', log: '', successCodes: [0] })).toThrow('FFmpeg 退出码 unknown');
  });

  it('prefers the reason why a process did not run to its end', () => {
    expect(() => assertSucceeded({ code: 0, ...streams, failure: 'aborted', error: '已取消' }, { program: 'FFmpeg', log: 'log', successCodes: [0] })).toThrow('已取消');
  });
});
