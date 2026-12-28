import type { DesktopApi, TaskExecutionEvent } from '../../shared/ipc';
import type { MediaTask } from '../../shared/types';
import type { ActionContext } from './actions/context';
import type { WorkspaceState } from './types';

function endsTask(event: TaskExecutionEvent): boolean {
  return event.type === 'complete' || event.type === 'failed' || (event.type === 'status' && event.status === 'cancelled');
}

function withEvent(task: MediaTask, event: TaskExecutionEvent): MediaTask {
  switch (event.type) {
    case 'status':
      return { ...task, status: event.status, etaSeconds: undefined, error: event.status === 'running' ? undefined : task.error };
    case 'progress':
      return { ...task, progress: event.progress, speed: event.speed ?? task.speed, etaSeconds: event.etaSeconds };
    case 'complete':
      return { ...task, status: 'completed', progress: 100, etaSeconds: 0, error: undefined };
    case 'failed':
      return { ...task, status: 'failed', error: event.error, etaSeconds: undefined };
  }
}

function withoutTask(submittedIds: ReadonlySet<string>, taskId: string): ReadonlySet<string> {
  return new Set([...submittedIds].filter((id) => id !== taskId));
}

function applyTaskEvent({ tasks, submittedIds }: WorkspaceState, event: TaskExecutionEvent): Partial<WorkspaceState> {
  return {
    tasks: tasks.map((task) => (task.id === event.taskId ? withEvent(task, event) : task)),
    submittedIds: endsTask(event) ? withoutTask(submittedIds, event.taskId) : submittedIds,
  };
}

/** Follows the tasks running in the main process. Events for tasks that no longer exist are ignored. */
export function followTaskEvents({ store, notify }: ActionContext, desktop: DesktopApi): () => void {
  return desktop.onTaskEvent((event) => {
    const state = store.getState();
    if (!state.tasks.some((task) => task.id === event.taskId)) return;
    store.setState(applyTaskEvent(state, event));
    if (event.type === 'failed') notify(event.error, 'error');
    if (event.type === 'complete') notify('任务处理完成。');
  });
}
