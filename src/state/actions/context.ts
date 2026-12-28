import type { DesktopApi } from '../../../shared/ipc';
import type { FeatureId, MediaTask } from '../../../shared/types';
import { FEATURE_UI, type ParameterTab } from '../../domain/featureUi';
import { isEditable } from '../selectors';
import type { Store } from '../store';
import type { WorkspaceActions, WorkspaceState } from '../types';
import type { RequestTracker } from './requests';

/** What every group of actions works with. */
export interface ActionContext {
  store: Store<WorkspaceState>;
  /** Missing in an ordinary browser. */
  desktop?: DesktopApi;
  notify: WorkspaceActions['notify'];
  /** Reads tracks, attachments and chapters into the given MKV tasks. Other tasks are skipped. Never rejects. */
  inspectTasks(tasks: MediaTask[]): Promise<void>;
  /** Removing a task abandons its requests, so a late answer cannot change the record even after an undo. */
  requests: Record<'inspections' | 'imports' | 'resets', RequestTracker>;
}

export const NO_TASKS: ReadonlySet<string> = new Set();
export const UNFILTERED = { filter: 'all', query: '' } as const satisfies Partial<WorkspaceState>;

export function idsOf(tasks: MediaTask[]): ReadonlySet<string> {
  return new Set(tasks.map((task) => task.id));
}

export function findTask(state: WorkspaceState, taskId: string): MediaTask | undefined {
  return state.tasks.find((task) => task.id === taskId);
}

/** Applies an edit unless the task is gone, submitted or completed. Tells whether the edit was allowed. */
export function editTask(store: Store<WorkspaceState>, taskId: string, edit: (task: MediaTask) => MediaTask): boolean {
  const state = store.getState();
  const task = findTask(state, taskId);
  if (!task || !isEditable(state, task)) return false;
  const edited = edit(task);
  if (edited !== task) store.setState({ tasks: state.tasks.map((item) => (item === task ? edited : item)) });
  return true;
}

export function requestPanel(state: WorkspaceState, tab: ParameterTab, reveal = true): Pick<WorkspaceState, 'panelRequest'> {
  return { panelRequest: { tab, sequence: state.panelRequest.sequence + 1, reveal } };
}

/** The tab with the most used settings of a feature. */
export function mainTab(featureId: FeatureId): ParameterTab {
  return FEATURE_UI[featureId].guide.target;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
