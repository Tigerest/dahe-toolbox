import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import type { ExecutionTask } from '../types';
import { buildFfmpegArgs } from './ffmpeg';
import { describeCommand } from './preview';

const task: ExecutionTask = {
  id: 'task-1',
  engine: 'ffmpeg',
  featureId: 'video-transcode',
  sources: ['C:\\Media Files\\input.mkv'],
  outputDirectory: 'D:\\Output',
  outputPath: 'D:\\Output\\input.mp4',
  parameters: DEFAULT_PARAMETERS,
};

describe('describeCommand', () => {
  it('shows the arguments the queue will use, quoted where needed', () => {
    const command = describeCommand(task);
    expect(command.startsWith('ffmpeg ')).toBe(true);
    expect(command).toContain('"C:\\Media Files\\input.mkv"');
    for (const argument of buildFfmpegArgs(task)) expect(command).toContain(argument);
  });

  it('names the files that only exist while a task runs', () => {
    expect(describeCommand({ ...task, featureId: 'video-merge', sources: ['C:\\1.mp4', 'C:\\2.mp4'] })).toContain('<自动生成的合并列表>');
    const chapterEditions = [{ key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [] }];
    expect(describeCommand({ ...task, engine: 'mkvmerge', featureId: 'mkv-workshop', chapterEditions })).toContain('<运行时生成的章节 XML>');
  });

  it('explains why a command cannot be built instead of inventing one', () => {
    expect(describeCommand({ ...task, parameters: { ...DEFAULT_PARAMETERS, trimStart: '00:00:10', trimEnd: '00:00:05' } })).toMatch(/^暂时无法生成命令：/);
    expect(describeCommand({ ...task, engine: 'mkvextract', featureId: 'track-extract' })).toBe('暂时无法生成命令：请至少选择一条要提取的轨道');
  });
});
