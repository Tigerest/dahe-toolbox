import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, expect, it, vi } from 'vitest';
import { ExecutionQueue } from '../../electron/execution/queue';
import type { TaskExecutionEvent } from '../../shared/ipc';
import { describeWithEngines, ENGINES } from './support/engines';
import { makeClip } from './support/media';
import { finalEvent, runTasks } from './support/queue';
import { AT_PLAYBACK_SPEED, createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

/** Process ids of the engines this test process has started, as Windows lists them. */
async function runningEngines(): Promise<number[]> {
  const query = `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${process.pid}' | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`;
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query]);
  const engines = new Set(Object.values(ENGINES).map((file) => path.basename(file)));
  return stdout.split(/\r?\n/).map((line) => line.split(' ')).filter(([, name]) => engines.has(name)).map(([id]) => Number(id));
}

function isAlive(processId: number): boolean {
  try {
    return process.kill(processId, 0);
  } catch {
    return false;
  }
}

describeWithEngines('queue', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('source.mkv');
    await makeClip(source, 20);
  });

  it('runs tasks one after the other and continues after a failure', async () => {
    const clip = { trimEnd: '00:00:01' };
    const first = createTask('lossless-trim', 'trim-copy', [source], clip);
    const broken = createTask('lossless-trim', 'trim-copy', [workspace.file('missing.mkv')], clip);
    const last = createTask('lossless-trim', 'trim-copy', [source], clip);
    const events = await runTasks([first, broken, last]);

    expect(events.filter((event) => event.type !== 'progress').map((event) => [event.taskId, event.type])).toEqual([
      [first.id, 'status'], [first.id, 'complete'],
      [broken.id, 'status'], [broken.id, 'failed'],
      [last.id, 'status'], [last.id, 'complete'],
    ]);
  });

  it('refuses a second batch while one is running', async () => {
    const task = createTask('lossless-trim', 'trim-copy', [source], { trimEnd: '00:00:01' });
    const answers: unknown[] = [];
    await runTasks([task], (event, queue) => {
      if (event.type === 'status') answers.push(queue.start([createTask('lossless-trim', 'trim-copy', [source])], ENGINES, () => undefined));
    });

    expect(answers).toEqual([{ accepted: false, error: '已有任务队列正在运行' }]);
  });

  it('shutdown ends the engine, removes the unfinished file and cancels the waiting tasks', async () => {
    const running = createTask('video-transcode', 'h264-balanced', [source], { ...AT_PLAYBACK_SPEED, encoderPreset: 'ultrafast' });
    const waiting = createTask('lossless-trim', 'trim-copy', [source]);
    const queue = new ExecutionQueue();
    const events: TaskExecutionEvent[] = [];
    queue.start([running, waiting], ENGINES, (event) => { events.push(event); });
    await vi.waitUntil(() => events.some((event) => event.type === 'progress') && existsSync(running.outputPath), { timeout: 20_000 });
    const started = await runningEngines();
    expect(started.map(isAlive)).toEqual([true]);

    await queue.shutdown();

    // Checked at once: the app exits right after shutdown() and would orphan anything that still runs.
    expect(started.map(isAlive)).toEqual([false]);
    expect([running, waiting].map((task) => existsSync(task.outputPath))).toEqual([false, false]);
    expect(queue.isRunning()).toBe(false);
    expect(await runningEngines()).toEqual([]);
    for (const task of [running, waiting]) expect(finalEvent(events, task.id)).toMatchObject({ status: 'cancelled' });
  });

  it('shutdown has nothing to do when no task is running', async () => {
    await expect(new ExecutionQueue().shutdown()).resolves.toBeUndefined();
  });
});
