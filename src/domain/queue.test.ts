import { describe, expect, it } from 'vitest';
import { FEATURES } from './features';
import { createTasks, withParameters } from './tasks';
import { editRestriction, filterTasks, parametersForPreset, relocateTask, reserveTaskOutputs, resetCompletedTasks, retryTask } from './queue';
import { taskIssue } from './taskIssue';
import type { MediaTask } from '../../shared/types';

function task(id = 'one', featureId = 'video-transcode'): MediaTask {
  const feature = FEATURES.find((item) => item.id === featureId)!;
  return createTasks({ feature, preset: feature.presets[0], inputPaths: [`C:\\Media\\${id}.mkv`], idFactory: () => id })[0];
}

describe('workspace workflow', () => {
  it('resets completed tasks for editing with settings intact and a new output path', () => {
    const finished = { ...task('mux', 'mkv-workshop'), status: 'completed' as const, progress: 100, speed: '4x', etaSeconds: 2, error: 'old',
      inspectionStatus: 'ready' as const, trackOptions: [{ key: '0:1', id: 1, sourceIndex: 0, selected: false, type: 'audio' as const, codec: 'AAC', codecId: 'A_AAC', language: 'jpn', name: 'Edited', defaultTrack: true, forcedTrack: false, enabledTrack: true }] };
    const reset = resetCompletedTasks([finished], new Set([finished.id]), new Set())[0];
    expect(reset).toMatchObject({ id: finished.id, status: 'queued', progress: 0, speed: undefined, etaSeconds: undefined, error: undefined });
    expect(reset.trackOptions).toEqual(finished.trackOptions);
    expect(reset.sources).toEqual(finished.sources);
    expect(reset.presetId).toEqual(finished.presetId);
    expect(reset.outputPath).not.toBe(finished.outputPath);
    expect(editRestriction([reset], new Set())).toBeUndefined();
    expect(finished.status).toBe('completed');
    expect(reset.parameters.overwrite).toBe(false);
    expect(reset.previousOutputs).toContain(finished.outputPath);
    const preset = FEATURES.find((feature) => feature.id === finished.featureId)!.presets[0];
    const changed = withParameters(reset, preset.parameters);
    expect(reserveTaskOutputs([changed], [])[0].outputPath).not.toBe(finished.outputPath);
    const occupied = reserveTaskOutputs([changed], [], [reset.outputPath])[0];
    expect(occupied.outputPath).not.toBe(reset.outputPath);
  });

  it('resets extraction targets without collisions and never unlocks submitted or running tasks', () => {
    const done = { ...task('sub', 'track-extract'), status: 'completed' as const, inspectionStatus: 'ready' as const };
    done.trackOptions = [{ key: '0:1', id: 1, sourceIndex: 0, selected: true, type: 'subtitles', codec: 'VobSub', codecId: 'S_VOBSUB', language: 'chi', name: '', defaultTrack: false, forcedTrack: false, enabledTrack: true, outputPath: 'C:\\Media\\sub.idx' }];
    done.outputPath = done.trackOptions[0].outputPath!;
    const running = { ...task('busy'), status: 'running' as const };
    const locked = { ...task('submitted'), status: 'completed' as const };
    const reset = resetCompletedTasks([done, running, locked], new Set([done.id, running.id, locked.id]), new Set([locked.id]));
    expect(reset[0].trackOptions![0].outputPath).toBe('C:\\Media\\sub_2.idx');
    expect(reset[0].outputPath).toBe(reset[0].trackOptions![0].outputPath);
    expect(reset[1]).toBe(running); expect(reset[2]).toBe(locked);
  });
  it('preserves the chosen clip range when changing between keyframe and precise cutting', () => {
    const previous = { ...task('clip', 'lossless-trim').parameters, trimStart: '00:00:01', trimEnd: '00:00:03' };
    const next = FEATURES.find((feature) => feature.id === 'lossless-trim')!.presets[1].parameters;
    expect(parametersForPreset('lossless-trim', next, previous)).toMatchObject({ trimStart: '00:00:01', trimEnd: '00:00:03', videoCodec: 'libx264', outputFormat: 'mp4' });
    expect(next.trimStart).toBe('');
  });

  it('keeps the chosen picture time and size while switching to single-image output', () => {
    const previous = { ...task('image', 'gif-image').parameters, trimStart: '00:00:02', trimEnd: '00:00:05', resolution: '480:-2' };
    const next = FEATURES.find((feature) => feature.id === 'gif-image')!.presets[1].parameters;
    expect(parametersForPreset('gif-image', next, previous)).toMatchObject({ trimStart: '00:00:02', trimEnd: '', resolution: '480:-2', outputFormat: 'jpg', videoCodec: 'mjpeg' });
    expect(parametersForPreset('video-transcode', next, previous).trimStart).toBe('');
  });
  it('blocks mixed feature edits and protects submitted queue snapshots', () => {
    expect(editRestriction([task(), task('two', 'audio-tools')], new Set())).toContain('不同功能');
    expect(editRestriction([task()], new Set(['one']))).toContain('执行队列');
    expect(editRestriction([{ ...task(), status: 'completed' }], new Set())).toContain('已完成');
    expect(editRestriction([task(), task('two')], new Set())).toBeUndefined();
  });

  it('retries failures without stale progress, errors or speed', () => {
    const failed = { ...task(), status: 'failed' as const, progress: 45, error: 'broken', speed: '2x', etaSeconds: 15 };
    expect(retryTask(failed)).toMatchObject({ status: 'queued', progress: 0, error: undefined, speed: undefined, etaSeconds: undefined });
    expect(failed.status).toBe('failed');
    const completed = { ...task(), status: 'completed' as const };
    expect(retryTask(completed)).toBe(completed);
  });

  it('reserves distinct output names across repeated additions and copies', () => {
    const original = task();
    const added = reserveTaskOutputs([task('one'), task('one')], [original]);
    expect(new Set([original, ...added].map((item) => item.outputPath.toLowerCase())).size).toBe(3);
    expect(withParameters(added[0], { ...added[0].parameters, quality: 18 }).outputPath).toBe(added[0].outputPath);
  });

  it('preserves extraction output when changing flags and reserves every extracted file', () => {
    const extract = task('tracks', 'track-extract');
    extract.trackOptions = [{ key: '0:1', id: 1, sourceIndex: 0, selected: true, type: 'audio', codec: 'AAC', codecId: 'A_AAC', language: 'und', name: '', defaultTrack: true, forcedTrack: false, enabledTrack: true, outputPath: 'C:\\Media\\tracks_track-1.aac' }];
    extract.outputPath = extract.trackOptions[0].outputPath!;
    expect(withParameters(extract, { ...extract.parameters, overwrite: true }).outputPath).toBe(extract.outputPath);
    const copy = reserveTaskOutputs([extract], [extract])[0];
    expect(copy.trackOptions![0].outputPath).not.toBe(extract.outputPath);
    expect(copy.outputPath).toBe(copy.trackOptions![0].outputPath);
    const moved = relocateTask(copy, 'D:\\Export');
    expect(moved.outputPath).toContain('D:\\Export\\');
    expect(moved.trackOptions![0].outputPath).toBe(moved.outputPath);
  });

  it('explains invalid ranges, missing tracks, duplicate targets and source overwrite', () => {
    const clip = task('clip', 'lossless-trim');
    clip.parameters.trimStart = '00:00:30';
    clip.parameters.trimEnd = '00:00:10';
    expect(taskIssue(clip, [clip])).toContain('终点');
    clip.parameters.trimEnd = 'bad';
    expect(taskIssue(clip, [clip])).toContain('时间');
    const extract = { ...task('tracks', 'track-extract'), inspectionStatus: 'ready' as const };
    expect(taskIssue(extract, [extract])).toContain('轨道');
    const original = task();
    expect(taskIssue(original, [original, { ...original, id: 'two' }])).toContain('同名');
    original.outputPath = original.sources[0];
    original.parameters.overwrite = true;
    expect(taskIssue(original, [original])).toContain('源文件');
  });

  it('filters by state and source, output or feature text together', () => {
    const items = [task(), { ...task('two', 'audio-tools'), status: 'failed' as const }];
    expect(filterTasks(items, 'failed', 'TWO')).toHaveLength(1);
    expect(filterTasks(items, 'queued', 'TWO')).toHaveLength(0);
    expect(filterTasks(items, 'all', '音频')).toHaveLength(1);
  });

  it('rejects unsupported subtitle burning and plain-second ranges before starting', () => {
    const item = task();
    item.parameters.subtitleMode = 'burn';
    expect(taskIssue(item, [item])).toContain('烧录');
    item.parameters.subtitleMode = 'copy';
    item.parameters.trimStart = '1';
    item.parameters.trimEnd = '3';
    expect(taskIssue(item, [item])).toContain('时间');
  });

  it('protects inputs of unselected tasks when only part of the queue starts', () => {
    const selected = task();
    const unselected = task('two');
    selected.outputPath = unselected.sources[0];
    selected.parameters.overwrite = true;
    expect(taskIssue(selected, [selected], [selected, unselected])).toContain('源文件');
  });
});
