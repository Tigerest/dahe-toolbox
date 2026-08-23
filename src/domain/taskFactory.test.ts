import { describe, expect, it } from 'vitest';
import { FEATURES } from './features';
import { createTasks } from './taskFactory';

const transcode = FEATURES.find((feature) => feature.id === 'video-transcode')!;
const merge = FEATURES.find((feature) => feature.id === 'video-merge')!;
const extract = FEATURES.find((feature) => feature.id === 'track-extract')!;

describe('createTasks', () => {
  it('creates one task per input for regular transforms', () => {
    let id = 0;
    const tasks = createTasks({
      feature: transcode,
      preset: transcode.presets[0],
      inputPaths: ['C:\\Media\\A.mkv', 'C:\\Media\\B.mkv'],
      idFactory: () => `task-${++id}`,
      now: () => new Date('2026-08-24T00:00:00.000Z'),
    });

    expect(tasks).toHaveLength(2);
    expect(tasks[0].outputPath).toBe('C:\\Media\\A_converted.mp4');
    expect(tasks[1].sources).toEqual(['C:\\Media\\B.mkv']);
  });

  it('groups all inputs into one merge task', () => {
    const tasks = createTasks({
      feature: merge,
      preset: merge.presets[0],
      inputPaths: ['D:\\One.mp4', 'D:\\Two.mp4'],
      idFactory: () => 'merge-1',
    });

    expect(tasks).toHaveLength(1);
    expect(tasks[0].sources).toHaveLength(2);
    expect(tasks[0].outputPath).toBe('D:\\One_merged.mkv');
  });

  it('deduplicates input paths case-insensitively', () => {
    const tasks = createTasks({
      feature: transcode,
      preset: transcode.presets[0],
      inputPaths: ['C:\\Media\\A.mkv', 'c:\\media\\a.mkv'],
      idFactory: () => 'task-1',
    });
    expect(tasks).toHaveLength(1);
  });

  it('snapshots preset parameters for every new task', () => {
    const preset = transcode.presets[0];
    const task = createTasks({
      feature: transcode,
      preset,
      inputPaths: ['C:\\A.mkv'],
      idFactory: () => 'task-1',
    })[0];

    preset.parameters.quality = 18;
    expect(task.parameters.quality).toBe(23);
    preset.parameters.quality = 23;
  });

  it('creates an inspectable MKVToolNix extraction task', () => {
    const task = createTasks({
      feature: extract,
      preset: extract.presets[0],
      inputPaths: ['C:\\Media\\episode.mkv'],
      idFactory: () => 'extract-1',
    })[0];
    expect(task.engine).toBe('mkvextract');
    expect(task.outputPath).toBe('C:\\Media\\episode_tracks.mka');
    expect(task.inspectionStatus).toBe('loading');
    expect(task.parameters).toMatchObject({ videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'disable' });
  });
});
