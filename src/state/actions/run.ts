import { resolveHardwareEncoder, type HardwareResolution } from '../../domain/hardware';
import { startBlocker } from '../selectors';
import type { WorkspaceActions } from '../types';
import { NO_TASKS, findTask, type ActionContext } from './context';

/** Requests that hand a task to the main process. Its progress comes back as task events. */
export function createRunActions({ store, desktop, notify }: ActionContext) {
  return {
    start: async (selectedOnly) => {
      const state = store.getState();
      const { capabilities } = state;
      const candidates = state.tasks.filter((task) => task.status === 'queued' && (!selectedOnly || state.selectedIds.has(task.id)));
      const blocker = startBlocker(state, candidates);
      if (blocker) notify(blocker, 'warning');
      if (blocker || !desktop) return;

      const resolutions = candidates.map((task): HardwareResolution => (capabilities ? resolveHardwareEncoder(task, capabilities) : { task }));
      const unsupported = resolutions.find((resolution) => resolution.error)?.error;
      if (unsupported) {
        notify(unsupported, 'error');
        return;
      }
      const fallbacks = new Set(resolutions.flatMap(({ fallback }) => (fallback ? [`${fallback.from} → ${fallback.to}`] : [])));
      if (fallbacks.size) notify(`硬件编码不可用，已降级：${[...fallbacks].join('、')}`, 'warning');

      const prepared = new Map(resolutions.map(({ task }) => [task.id, task]));
      store.setState({
        tasks: state.tasks.map((task) => prepared.get(task.id) ?? task),
        submittedIds: new Set(prepared.keys()),
      });
      const fail = (message: string) => {
        store.setState({ submittedIds: NO_TASKS });
        notify(message, 'error');
      };
      try {
        const result = await desktop.startTasks([...prepared.values()]);
        if (!result.accepted) fail(result.error);
      } catch (error) {
        fail(`启动失败：${String(error)}`);
      }
    },

    cancelTask: async (id) => {
      const status = findTask(store.getState(), id)?.status;
      if (status !== 'running' && status !== 'queued') return;
      try {
        const accepted = await desktop?.cancelTask(id);
        const { tasks, submittedIds } = store.getState();
        const task = tasks.find((item) => item.id === id);
        if (!task || task.status === 'cancelled') return;
        if (task.status === 'queued' && !submittedIds.has(id)) {
          store.setState({ tasks: tasks.map((item) => (item === task ? { ...task, status: 'cancelled' } : item)) });
        } else if (accepted) {
          notify('正在取消任务，请等待核心停止。');
        } else {
          notify('当前任务已经结束，无法取消。', 'warning');
        }
      } catch (error) {
        notify(`取消任务失败：${String(error)}`, 'error');
      }
    },

    previewTask: async (id) => {
      const task = findTask(store.getState(), id);
      if (!task) return;
      store.setState({ selectedIds: new Set([id]) });
      try {
        const result = await desktop?.previewMedia(task.sources[0]);
        if (result?.ok) notify('已使用 mpv 打开输入文件。');
        else notify(result?.error ?? '尚未检测到可用的 mpv 核心。', 'warning');
      } catch (error) {
        notify(`预览失败：${String(error)}`, 'error');
      }
    },

    showOutput: async (id) => {
      const task = findTask(store.getState(), id);
      if (!task) return;
      try {
        const location = task.outputDirectory || task.outputPath;
        // The folder of a file in a drive root is saved as `C:`, which Windows does not accept as a full path.
        await desktop?.showItem(/^[A-Za-z]:$/.test(location) ? `${location}\\` : location);
      } catch (error) {
        notify(`打开输出位置失败：${String(error)}`, 'error');
      }
    },
  } satisfies Partial<WorkspaceActions>;
}
