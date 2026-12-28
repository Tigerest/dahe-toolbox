import type { TaskExecutionEvent } from '../../shared/ipc';
import type { ExecutionTask } from '../../shared/types';
import type { ExecutionTools } from './tools';

export type ProgressUpdate = Omit<Extract<TaskExecutionEvent, { type: 'progress' }>, 'taskId' | 'type'>;

export interface JobContext {
  signal: AbortSignal;
  reportProgress: (update: ProgressUpdate) => void;
}

/** Writes the outputs of one task. Rejects when it fails or is aborted, and then leaves no partial output behind. */
export type Job = (task: ExecutionTask, tools: ExecutionTools, context: JobContext) => Promise<void>;
