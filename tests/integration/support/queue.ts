import { expect, vi } from 'vitest';
import { ExecutionQueue } from '../../../electron/execution/queue';
import type { TaskExecutionEvent } from '../../../shared/ipc';
import type { ExecutionTask } from '../../../shared/types';
import { ENGINES } from './engines';

type EventListener = (event: TaskExecutionEvent, queue: ExecutionQueue) => void;

/** Runs tasks in a queue of their own and returns every event once the queue is idle again. */
export async function runTasks(tasks: ExecutionTask[], onEvent?: EventListener): Promise<TaskExecutionEvent[]> {
  const queue = new ExecutionQueue();
  const events: TaskExecutionEvent[] = [];
  const result = queue.start(tasks, ENGINES, (event) => {
    events.push(event);
    onEvent?.(event, queue);
  });
  if (!result.accepted) throw new Error(result.error);
  try {
    await vi.waitUntil(() => !queue.isRunning(), { timeout: 40_000, interval: 20 });
  } finally {
    await queue.shutdown();
  }
  return events;
}

const isFinal = (event: TaskExecutionEvent): boolean => (
  event.type === 'complete' || event.type === 'failed' || (event.type === 'status' && event.status === 'cancelled')
);

/** The one event that ended the task. */
export function finalEvent(events: TaskExecutionEvent[], taskId: string): TaskExecutionEvent {
  const final = events.filter((event) => event.taskId === taskId && isFinal(event));
  expect(final, `final events of ${taskId}`).toHaveLength(1);
  return final[0];
}

/** Runs one task that has to succeed. A failure shows the message the user would get. */
export async function exportTask(task: ExecutionTask, onEvent?: EventListener): Promise<TaskExecutionEvent[]> {
  const events = await runTasks([task], onEvent);
  expect(events[0]).toEqual({ taskId: task.id, type: 'status', status: 'running' });
  expect(finalEvent(events, task.id)).toEqual({ taskId: task.id, type: 'complete' });
  return events;
}

/** Runs one task that has to fail and returns the message for the user. */
export async function failTask(task: ExecutionTask): Promise<string> {
  const final = finalEvent(await runTasks([task]), task.id);
  if (final.type !== 'failed') throw new Error(`The task ended with ${JSON.stringify(final)} instead of failing`);
  return final.error;
}

export function progressValues(events: TaskExecutionEvent[]): number[] {
  return events.flatMap((event) => (event.type === 'progress' ? [event.progress] : []));
}
