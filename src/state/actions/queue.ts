import { duplicateTask, isRetryable, reserveTaskOutputs, retryTask } from '../../domain/queue';
import { isLocked, visibleTasks } from '../selectors';
import type { WorkspaceActions } from '../types';
import { UNFILTERED, findTask, idsOf, mainTab, requestPanel, type ActionContext } from './context';
import { needsInspection } from './inspection';

/** Selecting, removing and re-queueing task records. Media files are never touched. */
export function createQueueActions({ store, notify, inspectTasks, requests }: ActionContext) {
  const removeTasks = (ids: string[]) => {
    const state = store.getState();
    const removable = state.tasks.filter((task) => ids.includes(task.id) && !isLocked(state, task));
    if (!removable.length) return;
    const removed = idsOf(removable);
    const without = (current: ReadonlySet<string>) => new Set([...current].filter((id) => !removed.has(id)));
    Object.values(requests).forEach((tracker) => removed.forEach(tracker.abandon));
    store.setState({
      tasks: state.tasks.filter((task) => !removed.has(task.id)),
      selectedIds: without(state.selectedIds),
      importingIds: without(state.importingIds),
      removedTasks: removable,
    });
    notify(`已移除 ${removed.size} 条任务记录，输入和输出文件均保留。`);
  };

  return {
    toggleTask: (id, additive) => {
      const state = store.getState();
      const target = findTask(state, id);
      if (!target) return;
      if (!additive) {
        store.setState({
          selectedIds: new Set([id]),
          featureId: target.featureId,
          ...requestPanel(state, mainTab(target.featureId)),
        });
        return;
      }
      const selectedIds = new Set(state.selectedIds);
      if (!selectedIds.delete(id)) selectedIds.add(id);
      store.setState({ selectedIds });
    },

    toggleVisibleTasks: () => {
      const state = store.getState();
      const visible = [...idsOf(visibleTasks(state))];
      const selectedIds = new Set(state.selectedIds);
      if (visible.every((id) => selectedIds.has(id))) visible.forEach((id) => selectedIds.delete(id));
      else visible.forEach((id) => selectedIds.add(id));
      store.setState({ selectedIds });
    },

    removeTasks,
    removeSelected: () => removeTasks([...store.getState().selectedIds]),
    clearCompleted: () => removeTasks([...idsOf(store.getState().tasks.filter((task) => task.status === 'completed'))]),

    undoRemoval: () => {
      const { tasks, removedTasks } = store.getState();
      if (!removedTasks.length) return;
      store.setState({ tasks: [...tasks, ...removedTasks], removedTasks: [], ...UNFILTERED });
      void inspectTasks(removedTasks.filter(needsInspection));
      notify('已恢复移除的任务记录。');
    },

    duplicateTask: (id) => {
      const { tasks } = store.getState();
      const source = tasks.find((task) => task.id === id);
      if (!source) return;
      const copy = duplicateTask(source, globalThis.crypto.randomUUID(), new Date().toISOString());
      store.setState({
        tasks: [...tasks, ...reserveTaskOutputs([copy], tasks)],
        selectedIds: new Set([copy.id]),
        ...UNFILTERED,
      });
      void inspectTasks([copy].filter(needsInspection));
      notify('已复制任务。');
    },

    retryTasks: (ids) => {
      const state = store.getState();
      const requested = new Set(ids ?? state.selectedIds);
      const targets = state.tasks.filter((task) => requested.has(task.id) && isRetryable(task) && !isLocked(state, task));
      if (!targets.length) return;
      const targetIds = idsOf(targets);
      store.setState({
        tasks: state.tasks.map((task) => (targetIds.has(task.id) ? retryTask(task) : task)),
        selectedIds: targetIds,
        ...UNFILTERED,
      });
      void inspectTasks(targets.filter(needsInspection));
      notify(`已将 ${targets.length} 个任务重新排队，点击开始执行。`);
    },
  } satisfies Partial<WorkspaceActions>;
}
