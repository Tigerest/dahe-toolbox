import type { DesktopApi } from '../../../shared/ipc';
import { pathKey } from '../../../shared/paths';
import type { MediaTask } from '../../../shared/types';
import { outputPaths, resetCompletedTasks } from '../../domain/queue';
import { isLocked } from '../selectors';
import type { WorkspaceActions, WorkspaceState } from '../types';
import { UNFILTERED, errorMessage, idsOf, mainTab, requestPanel, type ActionContext } from './context';
import { needsInspection } from './inspection';

const MAX_ATTEMPTS = 1000;
const FILES_PER_CHECK = 200;

function isResettable(state: WorkspaceState, task: MediaTask): boolean {
  return task.status === 'completed' && !isLocked(state, task);
}

/** The requested tasks that can be reset right now, and the queue with them reopened under new output names. */
function proposeReset(state: WorkspaceState, isRequested: (taskId: string) => boolean, occupied: string[]) {
  const targets = state.tasks.filter((task) => isRequested(task.id) && isResettable(state, task));
  const ids = idsOf(targets);
  const tasks = resetCompletedTasks(state.tasks, ids, state.submittedIds, occupied);
  return { targets, ids, tasks, outputs: tasks.filter((task) => ids.has(task.id)).flatMap(outputPaths) };
}

async function filesOnDisk(desktop: DesktopApi, paths: string[]): Promise<string[]> {
  const existing: string[] = [];
  for (let offset = 0; offset < paths.length; offset += FILES_PER_CHECK) {
    existing.push(...await desktop.existingFiles(paths.slice(offset, offset + FILES_PER_CHECK)));
  }
  return existing;
}

export function createResetActions({ store, desktop, notify, inspectTasks, requests }: ActionContext) {
  const reopen = async (files: DesktopApi, isRequested: (taskId: string) => boolean) => {
    const occupied: string[] = [];
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { ids, outputs } = proposeReset(store.getState(), isRequested, occupied);
      if (!ids.size) return;
      const taken = await filesOnDisk(files, outputs);
      if (taken.length) {
        occupied.push(...taken);
        continue;
      }

      // The queue may have changed during the check. Only names that were checked are used; otherwise check again.
      const checked = new Set(outputs.map(pathKey));
      const state = store.getState();
      const reset = proposeReset(state, isRequested, occupied);
      if (!reset.outputs.every((output) => checked.has(pathKey(output)))) continue;
      const first = reset.targets.at(0);
      if (!first) return;
      store.setState({
        tasks: reset.tasks,
        selectedIds: reset.ids,
        featureId: first.featureId,
        ...UNFILTERED,
        ...requestPanel(state, mainTab(first.featureId)),
      });
      void inspectTasks(reset.targets.filter(needsInspection));
      notify(`已重置 ${reset.ids.size} 个任务，可继续编辑。再次导出使用新文件名，保留已有结果。`);
      return;
    }
    throw new Error('同名结果过多，请先更改输出目录。');
  };

  return {
    resetCompleted: async (ids) => {
      const state = store.getState();
      if (state.resetting || !desktop) return;
      const wanted = new Set(ids ?? state.selectedIds);
      const targets = state.tasks.filter((task) => wanted.has(task.id) && isResettable(state, task));
      if (!targets.length) return;
      const requested = new Map(targets.map((task) => [task.id, requests.resets.begin(task.id)]));
      store.setState({ resetting: true });
      try {
        await reopen(desktop, (taskId) => requested.get(taskId)?.() ?? false);
      } catch (error) {
        notify(`重置失败：${errorMessage(error)}`, 'error');
      } finally {
        store.setState({ resetting: false });
      }
    },
  } satisfies Partial<WorkspaceActions>;
}
