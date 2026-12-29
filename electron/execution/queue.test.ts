import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaskExecutionEvent } from '../../shared/ipc';
import type { ExecutionTask } from '../../shared/types';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import { runFfmpegJob } from './ffmpegJob';
import type { JobContext } from './job';
import { ExecutionQueue } from './queue';
import { NotReplacedError } from './replacement';

vi.mock('./ffmpegJob', () => ({ runFfmpegJob: vi.fn() }));

interface StartedJob {
  context: JobContext;
  succeed: () => void;
  fail: (error: string | Error) => void;
}

const started = new Map<string, StartedJob>();

beforeEach(() => {
  started.clear();
  vi.mocked(runFfmpegJob).mockReset().mockImplementation((task, _tools, context) => new Promise((resolve, reject) => {
    started.set(task.id, { context, succeed: resolve, fail: (error) => reject(error instanceof Error ? error : new Error(error)) });
  }));
});

function task(id: string): ExecutionTask {
  return {
    id,
    engine: 'ffmpeg',
    featureId: 'video-transcode',
    sources: ['C:\\Media\\input.mkv'],
    outputDirectory: 'D:\\Output',
    outputPath: `D:\\Output\\${id}.mp4`,
    parameters: DEFAULT_PARAMETERS,
  };
}

/** Starts the tasks and records every event as `<id> <what happened>`. */
function startQueue(...ids: string[]) {
  const queue = new ExecutionQueue();
  const events: string[] = [];
  const describeEvent = (event: TaskExecutionEvent) => {
    if (event.type === 'status') return event.status;
    if (event.type === 'progress') return `${event.progress}%`;
    return event.type === 'failed' ? `failed: ${event.error}` : event.type;
  };
  const result = queue.start(ids.map(task), {}, (event) => events.push(`${event.taskId} ${describeEvent(event)}`));
  return { queue, events, result };
}

async function jobOf(id: string): Promise<StartedJob> {
  return vi.waitFor(() => {
    const job = started.get(id);
    if (!job) throw new Error(`${id} has not started`);
    return job;
  });
}

const untilIdle = (queue: ExecutionQueue) => vi.waitFor(() => expect(queue.isRunning()).toBe(false));

describe('ExecutionQueue', () => {
  it('runs the tasks one after the other', async () => {
    const { queue, events, result } = startQueue('a', 'b');
    expect(result).toEqual({ accepted: true });
    expect(queue.isRunning()).toBe(true);
    (await jobOf('a')).context.reportProgress({ progress: 40 });
    expect(started.has('b')).toBe(false);
    started.get('a')!.succeed();
    (await jobOf('b')).succeed();
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'a 40%', 'a complete', 'b running', 'b complete']);
  });

  it('continues after a failed task', async () => {
    const { queue, events } = startQueue('a', 'b');
    (await jobOf('a')).fail('编码失败');
    (await jobOf('b')).succeed();
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'a failed: 编码失败', 'b running', 'b complete']);
  });

  it('refuses a second batch, an empty batch and repeated IDs', async () => {
    const { queue } = startQueue('a');
    expect(queue.start([task('b')], {}, vi.fn())).toEqual({ accepted: false, error: '已有任务队列正在运行' });
    (await jobOf('a')).succeed();
    await untilIdle(queue);
    expect(queue.start([], {}, vi.fn())).toEqual({ accepted: false, error: '没有等待执行的任务' });
    expect(queue.start([task('a'), task('a')], {}, vi.fn())).toEqual({ accepted: false, error: '任务队列包含重复的任务标识' });
  });

  it('fails a task without inputs', async () => {
    const queue = new ExecutionQueue();
    const emit = vi.fn();
    queue.start([{ ...task('a'), sources: [] }], {}, emit);
    await untilIdle(queue);
    expect(emit).toHaveBeenLastCalledWith({ taskId: 'a', type: 'failed', error: '任务没有输入文件' });
  });

  it('cancels a waiting task at once and never starts it', async () => {
    const { queue, events } = startQueue('a', 'b', 'c');
    expect(queue.cancel('b')).toBe(true);
    expect(events).toEqual(['a running', 'b cancelled']);
    expect(queue.cancel('b')).toBe(false);
    (await jobOf('a')).succeed();
    (await jobOf('c')).succeed();
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'b cancelled', 'a complete', 'c running', 'c complete']);
    expect(started.has('b')).toBe(false);
  });

  it('cancels a running task when its job has stopped', async () => {
    const { queue, events } = startQueue('a');
    const job = await jobOf('a');
    expect(queue.cancel('a')).toBe(true);
    expect(queue.cancel('a')).toBe(true);
    expect(job.context.signal.aborted).toBe(true);
    expect(events).toEqual(['a running']);
    job.context.reportProgress({ progress: 100 });
    job.fail('已取消');
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'a cancelled']);
  });

  it('keeps a job that succeeded in spite of a late cancel complete', async () => {
    const { queue, events } = startQueue('a');
    const job = await jobOf('a');
    job.succeed();
    queue.cancel('a');
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'a complete']);
    expect(queue.cancel('a')).toBe(false);
    expect(events).toHaveLength(2);
  });

  it('tells where a finished file was kept in spite of a late cancel', async () => {
    const { queue, events } = startQueue('a');
    const job = await jobOf('a');
    queue.cancel('a');
    job.fail(new NotReplacedError('新文件保存在别处'));
    await untilIdle(queue);
    expect(events).toEqual(['a running', 'a failed: 新文件保存在别处']);
  });

  it('refuses to cancel a task from its own final event', async () => {
    const queue = new ExecutionQueue();
    const answers: boolean[] = [];
    queue.start([task('a')], {}, (event) => {
      if (event.type === 'complete') answers.push(queue.cancel('a'));
    });
    (await jobOf('a')).succeed();
    await untilIdle(queue);
    expect(answers).toEqual([false]);
  });

  it('does not know tasks outside the batch', async () => {
    const { queue } = startQueue('a');
    expect(queue.cancel('x')).toBe(false);
    (await jobOf('a')).succeed();
    await untilIdle(queue);
  });
});

describe('shutdown', () => {
  it('resolves at once when nothing runs', async () => {
    await expect(new ExecutionQueue().shutdown()).resolves.toBeUndefined();
  });

  it('cancels every task and waits for the running job to clean up', async () => {
    const { queue, events } = startQueue('a', 'b', 'c');
    const job = await jobOf('a');
    let finished = false;
    const shutdown = queue.shutdown().then(() => { finished = true; });
    expect(job.context.signal.aborted).toBe(true);
    await new Promise((resolve) => { setImmediate(resolve); });
    expect(finished).toBe(false);
    job.fail('已取消');
    await shutdown;
    expect(queue.isRunning()).toBe(false);
    expect(events).toEqual(['a running', 'b cancelled', 'c cancelled', 'a cancelled']);
  });
});
