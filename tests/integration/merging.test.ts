import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { describeWithEngines } from './support/engines';
import { makeClip } from './support/media';
import { expectDuration, pictureHashes, probe } from './support/probe';
import { exportTask, failTask } from './support/queue';
import { createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('merging', () => {
  const workspace = useWorkspace();
  let short = '';
  let long = '';

  beforeAll(async () => {
    short = workspace.file('short.mkv');
    long = workspace.file('long.mkv');
    await Promise.all([makeClip(short, 1), makeClip(long, 3)]);
  });

  it('joins the clips in the given order without losing a frame', async () => {
    const task = createTask('video-merge', 'merge-copy', [long, short]);
    await exportTask(task);

    expectDuration(await probe(task.outputPath), 4);
    expect(await pictureHashes(task.outputPath)).toEqual([...await pictureHashes(long), ...await pictureHashes(short)]);
  });

  it.each([
    { problem: 'missing', prepare: () => Promise.resolve() },
    { problem: 'damaged', prepare: (file: string) => writeFile(file, 'not a media file') },
  ])('fails when a later clip is $problem instead of delivering a shortened film', async ({ problem, prepare }) => {
    const broken = workspace.file(`${problem}.mkv`);
    await prepare(broken);
    const task = createTask('video-merge', 'merge-copy', [short, broken]);

    expect(await failTask(task)).not.toBe('');
    expect(existsSync(task.outputPath)).toBe(false);
  });
});
