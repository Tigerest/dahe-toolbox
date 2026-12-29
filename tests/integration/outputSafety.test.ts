import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MediaTask, TaskParameters } from '../../shared/types';
import { outputPaths } from '../../src/domain/queue';
import { describeWithEngines } from './support/engines';
import { addResources, makeClip } from './support/media';
import { expectDuration, probe } from './support/probe';
import { exportTask, failTask } from './support/queue';
import { createMuxTask, createTask, withSourceInfo } from './support/tasks';
import { useWorkspace } from './support/workspace';

const EARLIER_CONTENT = 'an earlier result';

describeWithEngines('existing and unfinished files', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    const bare = workspace.file('bare.mkv');
    source = workspace.file('source.mkv');
    await makeClip(bare, 2);
    await addResources(bare, source, { chapters: [{ start: '00:00:00.000', title: '开场' }] });
  });

  describe.each<{ engine: string; create: (changes: Partial<TaskParameters>) => Promise<MediaTask> }>([
    { engine: 'FFmpeg', create: async (changes) => createTask('video-transcode', 'stream-copy', [source], changes) },
    { engine: 'mkvmerge', create: (changes) => createMuxTask([source], changes) },
    { engine: 'mkvextract', create: (changes) => withSourceInfo(createTask('track-extract', 'extract-audio-all', [source], changes)) },
  ])('$engine', ({ create }) => {
    async function withEarlierResult(changes: Partial<TaskParameters>): Promise<MediaTask> {
      const task = await create(changes);
      await mkdir(task.outputDirectory);
      await Promise.all(outputPaths(task).map((file) => writeFile(file, EARLIER_CONTENT)));
      return task;
    }

    it('keeps an existing file and says so when overwriting is off', async () => {
      const task = await withEarlierResult({ overwrite: false });

      expect(await failTask(task)).toContain('已存在');
      expect(await readFile(task.outputPath, 'utf8')).toBe(EARLIER_CONTENT);
    });

    it('replaces an existing file when overwriting is on', async () => {
      const task = await withEarlierResult({ overwrite: true });
      const before = await readdir(task.outputDirectory);
      await exportTask(task);

      expectDuration(await probe(task.outputPath), 2);
      expect(await readdir(task.outputDirectory)).toEqual(before);
    });
  });

  it('removes the file FFmpeg had already created when the export fails', async () => {
    const h264IsNotAllowedInWebm = { outputFormat: 'webm' };
    const task = createTask('video-transcode', 'stream-copy', [source], h264IsNotAllowedInWebm);

    expect(await failTask(task)).not.toBe('');
    expect(await readdir(task.outputDirectory)).toEqual([]);
  });

  it('keeps the earlier file when the export that should replace it fails', async () => {
    const task = createTask('video-transcode', 'stream-copy', [source], { outputFormat: 'webm', overwrite: true });
    await mkdir(task.outputDirectory);
    await writeFile(task.outputPath, EARLIER_CONTENT);

    expect(await failTask(task)).not.toBe('');
    expect(await readFile(task.outputPath, 'utf8')).toBe(EARLIER_CONTENT);
    expect(await readdir(task.outputDirectory)).toHaveLength(1);
  });

  it('explains a missing source', async () => {
    const missing = workspace.file('missing.mkv');
    const task = createTask('video-transcode', 'h264-balanced', [missing]);

    expect(await failTask(task)).toContain('No such file or directory');
    expect(existsSync(task.outputPath)).toBe(false);
  });

  describe('temporary files', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    it('are removed after successful and failed tasks', async () => {
      const temporary = workspace.file('temporary');
      await mkdir(temporary);
      const mux = await createMuxTask([source]);
      expect(mux.chapterEditions).toHaveLength(1);
      vi.stubEnv('TEMP', temporary);

      await exportTask(mux);
      await exportTask(createTask('video-merge', 'merge-copy', [source, workspace.file('bare.mkv')]));
      await failTask(createTask('video-merge', 'merge-copy', [source, workspace.file('bare.mkv')], { outputFormat: 'webm' }));
      await failTask({ ...mux, sources: [path.join(temporary, 'missing.mkv')], parameters: { ...mux.parameters, overwrite: true } });

      expect(await readdir(temporary)).toEqual([]);
    });
  });
});
