import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import type { ExecutionTask, TaskParameters } from '../types';
import { buildFfmpegArgs, usesConcatList } from './ffmpeg';

const task: ExecutionTask = {
  id: 'task-1',
  engine: 'ffmpeg',
  featureId: 'video-transcode',
  sources: ['C:\\Media Files\\input.mkv'],
  outputDirectory: 'D:\\Output',
  outputPath: 'D:\\Output\\input.mp4',
  parameters: { ...DEFAULT_PARAMETERS, customVideoArgs: '-tune "film grain"' },
};

const withParameters = (parameters: Partial<TaskParameters>): ExecutionTask => ({ ...task, parameters: { ...task.parameters, ...parameters } });

/** The option together with the value that follows it. */
const optionIn = (args: string[], option: string) => args.slice(args.indexOf(option), args.indexOf(option) + 2);

describe('buildFfmpegArgs', () => {
  it('builds a structured H.264 command', () => {
    const args = buildFfmpegArgs(task);
    expect(args).toContain('C:\\Media Files\\input.mkv');
    expect(args).toContain('libx264');
    expect(args).toContain('film grain');
    expect(args).toContain('mov_text');
    expect(args.at(-1)).toBe('D:\\Output\\input.mp4');
  });

  it('exports one audio stream to single-track formats and excludes subtitles from old audio presets', () => {
    const audio = (parameters: Partial<TaskParameters>) => buildFfmpegArgs({ ...withParameters({ videoCodec: 'disable', ...parameters }), featureId: 'audio-tools' });
    const args = audio({ outputFormat: 'flac', audioCodec: 'flac' });
    expect(optionIn(args, '-map')).toEqual(['-map', '0:a:0']);
    expect(args).not.toContain('0:s?');
    expect(args).toContain('-sn');
    expect(audio({ outputFormat: 'mka', audioCodec: 'copy' })).toContain('0:a');
  });

  it('keeps only the first video stream for GIF and image exports even with legacy subtitle settings', () => {
    const args = buildFfmpegArgs({ ...withParameters({ outputFormat: 'gif', videoCodec: 'gif' }), featureId: 'gif-image' });
    expect(optionIn(args, '-map')).toEqual(['-map', '0:V:0']);
    expect(args).not.toContain('0:a?');
    expect(args).toContain('-an');
    expect(args).toContain('-sn');
  });

  it('turns absolute trim start/end points into the correct output duration', () => {
    const args = buildFfmpegArgs(withParameters({ trimStart: '00:00:10.500', trimEnd: '00:00:25.750' }));
    expect(optionIn(args, '-t')).toEqual(['-t', '15.25']);
    expect(args).not.toContain('-to');
  });

  it('rejects a trim end before its start', () => {
    expect(() => buildFfmpegArgs(withParameters({ trimStart: '00:00:10', trimEnd: '00:00:09' }))).toThrow(/终点必须晚于/);
  });

  it('applies audio normalization to audio-only transcodes', () => {
    const args = buildFfmpegArgs(withParameters({ videoCodec: 'disable', audioNormalize: true }));
    expect(optionIn(args, '-af')).toEqual(['-af', 'loudnorm=I=-16:LRA=11:TP=-1.5']);
  });

  it.each<[Partial<TaskParameters>, RegExp]>([
    [{ audioCodec: 'copy', audioNormalize: true }, /响度标准化需要重新编码音频/],
    [{ videoCodec: 'copy', deinterlace: true }, /反交错需要重新编码视频/],
    [{ subtitleMode: 'burn' }, /尚未支持字幕烧录/],
  ])('refuses settings FFmpeg cannot combine: %o', (parameters, message) => {
    expect(() => buildFfmpegArgs(withParameters(parameters))).toThrow(message);
  });

  it('replaces the inputs of a merge task with its list file', () => {
    const merge: ExecutionTask = { ...task, featureId: 'video-merge', sources: ['C:\\1.mp4', 'C:\\2.mp4'] };
    expect(usesConcatList(merge)).toBe(true);
    expect(usesConcatList({ ...merge, sources: ['C:\\1.mp4'] })).toBe(false);
    expect(usesConcatList({ ...merge, featureId: 'video-transcode' })).toBe(false);
    const args = buildFfmpegArgs(merge, { concatListPath: 'C:\\Temp\\inputs.ffconcat' });
    expect(args.slice(args.indexOf('-f'), args.indexOf('-i') + 2)).toEqual(['-f', 'concat', '-safe', '0', '-i', 'C:\\Temp\\inputs.ffconcat']);
    expect(args).not.toContain('C:\\1.mp4');
  });

  it('asks for machine-readable progress only when the queue runs the command', () => {
    expect(buildFfmpegArgs(task)).not.toContain('-progress');
    expect(optionIn(buildFfmpegArgs(task, { reportProgress: true }), '-progress')).toEqual(['-progress', 'pipe:1']);
  });
});
