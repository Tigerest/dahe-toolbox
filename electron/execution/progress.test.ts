import { describe, expect, it } from 'vitest';
import type { ProgressUpdate } from './job';
import { createFfmpegProgressReader, createPercentReader } from './progress';

function readFfmpeg(duration: number, ...chunks: string[]): ProgressUpdate[] {
  const updates: ProgressUpdate[] = [];
  const read = createFfmpegProgressReader(duration, (update) => updates.push(update));
  chunks.forEach(read);
  return updates;
}

function readPercent(...chunks: string[]): number[] {
  const values: number[] = [];
  const read = createPercentReader(({ progress }) => values.push(progress));
  chunks.forEach(read);
  return values;
}

describe('createFfmpegProgressReader', () => {
  it('turns every report into progress, speed and remaining time', () => {
    expect(readFfmpeg(20, 'fps=30.0\nout_time=00:00:05.000000\nspeed=2.5x\nprogress=continue\n')).toEqual([
      { progress: 25, speed: '2.5x', etaSeconds: 6 },
    ]);
  });

  it('joins lines that are split between reads', () => {
    expect(readFfmpeg(10, 'out_time=00:00', ':05.000000\r', '\nspeed=1x\r\nprogress=cont', 'inue\r\n')).toEqual([
      { progress: 50, speed: '1x', etaSeconds: 5 },
    ]);
  });

  it('keeps the position, but not the speed, when a report lacks them', () => {
    const updates = readFfmpeg(10, 'out_time=00:00:05.0\nspeed=1x\nprogress=continue\nout_time=N/A\nspeed=N/A\nprogress=continue\nprogress=continue\n');
    expect(updates.slice(1)).toEqual([{ progress: 50, speed: 'N/A' }, { progress: 50 }]);
  });

  it('stays between 0 and 100 and ends at 100', () => {
    const report = (time: string, state: string) => `out_time=${time}\nspeed=1x\nprogress=${state}\n`;
    const updates = readFfmpeg(10, report('-00:00:00.02', 'continue'), report('N/A', 'continue'), report('00:00:12.0', 'continue'), report('00:00:09.0', 'end'));
    expect(updates.map((update) => update.progress)).toEqual([0, 0, 100, 100]);
    expect(updates[2].etaSeconds).toBe(0);
  });

  it('reports no remaining time when duration or speed is unknown', () => {
    expect(readFfmpeg(0, 'out_time=00:00:05.0\nspeed=1x\nprogress=continue\n')).toEqual([{ progress: 0, speed: '1x' }]);
    expect(readFfmpeg(10, 'out_time=00:00:05.0\nspeed=N/A\nprogress=continue\n')).toEqual([{ progress: 50, speed: 'N/A' }]);
  });
});

describe('createPercentReader', () => {
  it('reports the latest value of each read, and only when it changes', () => {
    expect(readPercent('Progress: 1%\rProgress: 2%\r', 'Progress: 2%\r', 'Progress: 3%\r', 'The cue entries are written.\r\n')).toEqual([2, 3]);
  });

  it('reads values that are split between reads', () => {
    expect(readPercent('mkvmerge v100.0\r\nProg', 'ress: 4', '2%\rProgress: 1', '00%\r')).toEqual([42, 100]);
  });
});
