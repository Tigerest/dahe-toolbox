import type { StartResult, TaskExecutionEvent } from '../../shared/ipc';
import type { ExecutionTask, TaskEngine } from '../../shared/types';
import { runFfmpegJob } from './ffmpegJob';
import type { Job } from './job';
import { runMkvextractJob } from './mkvextractJob';
import { runMkvmergeJob } from './mkvmergeJob';
import { NotReplacedError } from './replacement';
import type { ExecutionTools } from './tools';

type Emit = (event: TaskExecutionEvent) => void;

interface Batch {
  waiting: ExecutionTask[];
  active?: { taskId: string; controller: AbortController };
  tools: ExecutionTools;
  emit: Emit;
}

const JOBS: Record<TaskEngine, Job> = {
  ffmpeg: runFfmpegJob,
  mkvmerge: runMkvmergeJob,
  mkvextract: runMkvextractJob,
};

/** Runs one batch of tasks at a time, one task after the other. */
export class ExecutionQueue {
  private batch?: Batch;
  private finished: Promise<void> = Promise.resolve();

  isRunning(): boolean {
    return this.batch !== undefined;
  }

  start(tasks: ExecutionTask[], tools: ExecutionTools, emit: Emit): StartResult {
    if (this.batch) return { accepted: false, error: '已有任务队列正在运行' };
    if (!tasks.length) return { accepted: false, error: '没有等待执行的任务' };
    if (new Set(tasks.map((task) => task.id)).size !== tasks.length) {
      return { accepted: false, error: '任务队列包含重复的任务标识' };
    }
    this.batch = { waiting: [...tasks], tools, emit };
    this.finished = this.runBatch(this.batch);
    return { accepted: true };
  }

  /** Returns false when the task is not part of the running batch, or has already ended. */
  cancel(taskId: string): boolean {
    const { batch } = this;
    if (!batch) return false;
    if (batch.active?.taskId === taskId) {
      batch.active.controller.abort();
      return true;
    }
    const index = batch.waiting.findIndex((task) => task.id === taskId);
    if (index < 0) return false;
    batch.waiting.splice(index, 1);
    batch.emit({ taskId, type: 'status', status: 'cancelled' });
    return true;
  }

  /** Cancels every task and resolves when all engine processes have ended and partial outputs are gone. */
  async shutdown(): Promise<void> {
    const waiting = this.batch?.waiting ?? [];
    for (const { id } of [...waiting]) this.cancel(id);
    this.batch?.active?.controller.abort();
    await this.finished;
  }

  private async runBatch(batch: Batch): Promise<void> {
    try {
      for (let task = batch.waiting.shift(); task; task = batch.waiting.shift()) await this.runTask(task, batch);
    } finally {
      this.batch = undefined;
    }
  }

  private async runTask(task: ExecutionTask, batch: Batch): Promise<void> {
    const { tools, emit } = batch;
    const taskId = task.id;
    const controller = new AbortController();
    const { signal } = controller;
    batch.active = { taskId, controller };
    emit({ taskId, type: 'status', status: 'running' });

    let outcome: TaskExecutionEvent;
    try {
      if (!task.sources.length) throw new Error('任务没有输入文件');
      await JOBS[task.engine](task, tools, {
        signal,
        // FFmpeg reports 100 % when it stops, which would be wrong for a cancelled task.
        reportProgress: (update) => {
          if (!signal.aborted) emit({ taskId, type: 'progress', ...update });
        },
      });
      outcome = { taskId, type: 'complete' };
    } catch (error) {
      // A file that was finished before the task was cancelled is kept, and the user has to know where.
      outcome = signal.aborted && !(error instanceof NotReplacedError)
        ? { taskId, type: 'status', status: 'cancelled' }
        : { taskId, type: 'failed', error: error instanceof Error ? error.message : String(error) };
    }
    batch.active = undefined;
    emit(outcome);
  }
}
