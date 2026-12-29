import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import type { TaskExecutionEvent } from '../../shared/ipc';
import type { MediaTask } from '../../shared/types';
import { outputPaths } from '../../src/domain/queue';
import { describeWithEngines } from './support/engines';
import { makeEpisode } from './support/media';
import { finalEvent, runTasks } from './support/queue';
import { AT_PLAYBACK_SPEED, createMuxTask, createTask, withSourceInfo } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('cancellation', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('episode.mkv');
    await makeEpisode(source, 20);
  });

  /** Runs a task, cancels it at the first event the condition accepts, and checks that nothing is left of it. */
  async function cancelWhen(task: MediaTask, condition: (event: TaskExecutionEvent) => boolean): Promise<void> {
    const answers: boolean[] = [];
    const events = await runTasks([task], (event, queue) => {
      if (!answers.length && condition(event)) answers.push(queue.cancel(task.id));
    });

    expect(answers).toEqual([true]);
    expect(finalEvent(events, task.id)).toEqual({ taskId: task.id, type: 'status', status: 'cancelled' });
    expect(outputPaths(task).filter(existsSync)).toEqual([]);
  }

  it('stops a running export and removes the unfinished file', async () => {
    let sawFile = false;
    const task = createTask('video-transcode', 'h264-balanced', [source], { ...AT_PLAYBACK_SPEED, encoderPreset: 'ultrafast' });
    await cancelWhen(task, (event) => {
      sawFile = existsSync(task.outputPath);
      return event.type === 'progress' && sawFile;
    });

    expect(sawFile).toBe(true);
  });

  it('stops a task that is still being prepared', async () => {
    await cancelWhen(createTask('video-transcode', 'h264-balanced', [source]), (event) => event.type === 'status');
  });

  it('stops MKV packaging', async () => {
    await cancelWhen(await createMuxTask([source]), (event) => event.type === 'progress');
  });

  it('stops track extraction and removes every file it started', async () => {
    const task = await withSourceInfo(createTask('track-extract', 'extract-audio-all', [source]));
    expect(outputPaths(task)).toHaveLength(2);
    await cancelWhen(task, (event) => event.type === 'progress');
  });

  it.each<{ engine: string; create: () => MediaTask | Promise<MediaTask> }>([
    { engine: 'FFmpeg', create: () => createTask('lossless-trim', 'trim-copy', [source], { ...AT_PLAYBACK_SPEED, overwrite: true }) },
    { engine: 'mkvmerge', create: () => createMuxTask([source], { overwrite: true }) },
    { engine: 'mkvextract', create: () => withSourceInfo(createTask('track-extract', 'extract-audio-all', [source], { overwrite: true })) },
  ])('leaves the files that $engine was going to replace', async ({ create }) => {
    const task = await create();
    await mkdir(task.outputDirectory, { recursive: true });
    await Promise.all(outputPaths(task).map((file) => writeFile(file, 'an earlier result')));
    const before = await readdir(task.outputDirectory);
    const events = await runTasks([task], (event, queue) => {
      if (event.type === 'progress') queue.cancel(task.id);
    });

    expect(finalEvent(events, task.id)).toMatchObject({ status: 'cancelled' });
    expect(await readdir(task.outputDirectory)).toEqual(before);
    expect(await Promise.all(outputPaths(task).map((file) => readFile(file, 'utf8')))).toEqual(outputPaths(task).map(() => 'an earlier result'));
  });

  it('takes a waiting task out of the queue and finishes the running one', async () => {
    const running = createTask('lossless-trim', 'trim-copy', [source], { ...AT_PLAYBACK_SPEED, trimEnd: '00:00:01' });
    const waiting = createTask('lossless-trim', 'trim-copy', [source]);
    const answers: boolean[] = [];
    const events = await runTasks([running, waiting], (event, queue) => {
      if (event.taskId === running.id && event.type === 'status') answers.push(queue.cancel(waiting.id), queue.cancel('unknown task'));
    });

    expect(answers).toEqual([true, false]);
    expect(finalEvent(events, running.id).type).toBe('complete');
    expect(events.filter((event) => event.taskId === waiting.id)).toEqual([{ taskId: waiting.id, type: 'status', status: 'cancelled' }]);
    expect(existsSync(waiting.outputPath)).toBe(false);
  });

  it('continues with the next task after a cancelled one', async () => {
    const first = createTask('video-transcode', 'h264-balanced', [source], AT_PLAYBACK_SPEED);
    const second = createTask('lossless-trim', 'trim-copy', [source], { trimEnd: '00:00:01' });
    const events = await runTasks([first, second], (event, queue) => {
      if (event.taskId === first.id && event.type === 'progress') queue.cancel(first.id);
    });

    expect(finalEvent(events, first.id)).toMatchObject({ status: 'cancelled' });
    expect(finalEvent(events, second.id).type).toBe('complete');
  });
});
