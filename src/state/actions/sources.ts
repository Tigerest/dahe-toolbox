import type { DesktopApi } from '../../../shared/ipc';
import { LIMITS } from '../../../shared/limits';
import { fileNameOf, pathKey } from '../../../shared/paths';
import type { MediaTask } from '../../../shared/types';
import { appendTrackSources } from '../../domain/resources';
import { isEditable } from '../selectors';
import type { WorkspaceActions } from '../types';
import { editTask, errorMessage, findTask, type ActionContext } from './context';
import { readSources } from './inspection';

function acceptsSources(task: MediaTask): boolean {
  return task.engine === 'mkvmerge' || task.featureId === 'video-merge';
}

function withoutKnownPaths(paths: string[], known: string[]): string[] {
  const seen = new Set(known.map(pathKey));
  return paths.filter((path) => {
    const isNew = !seen.has(pathKey(path));
    seen.add(pathKey(path));
    return isNew;
  });
}

/** The input files of a single task. */
export function createSourceActions({ store, desktop, notify, inspectTasks, requests }: ActionContext) {
  const setImporting = (taskId: string, importing: boolean) => store.setState((state) => {
    const importingIds = new Set(state.importingIds);
    if (importing) importingIds.add(taskId);
    else importingIds.delete(taskId);
    return { importingIds };
  });

  const importSources = async (api: DesktopApi, taskId: string, selected: string[], isCurrent: () => boolean) => {
    const task = findTask(store.getState(), taskId);
    if (!task || !isCurrent()) return;
    const paths = withoutKnownPaths(selected, task.sources);
    if (!paths.length) {
      if (selected.length) notify('所选文件已在当前任务中，可在列表恢复已移除的轨道。', 'warning');
      return;
    }
    if (task.sources.length + paths.length > LIMITS.sourcesPerTask) throw new Error(`单个任务最多添加 ${LIMITS.sourcesPerTask} 个输入文件。`);

    if (task.engine !== 'mkvmerge') {
      const added = editTask(store, taskId, (current) => ({ ...current, sources: [...current.sources, ...paths] }));
      if (added) notify(`已向合并清单添加 ${paths.length} 个片段。`);
      return;
    }
    const infos = await readSources(api, paths, (error, source) => `${fileNameOf(source)}：${error}`);
    if (isCurrent() && editTask(store, taskId, (current) => appendTrackSources(current, infos))) {
      notify(`已向当前任务添加 ${infos.reduce((count, info) => count + info.tracks.length, 0)} 条轨道。`);
    }
  };

  return {
    inspectTask: async (taskId) => {
      const state = store.getState();
      const task = findTask(state, taskId);
      if (task && isEditable(state, task)) await inspectTasks([task]);
    },

    addSources: async (taskId, droppedPaths) => {
      const state = store.getState();
      const task = findTask(state, taskId);
      if (!desktop || !task || state.importingIds.has(taskId)) return;
      if (!isEditable(state, task)) {
        if (droppedPaths?.length) notify(task.status === 'completed' ? '先点击“重置并编辑”，即可继续添加轨道。' : '当前任务不能编辑，请等待执行结束。', 'warning');
        return;
      }
      if (!acceptsSources(task)) return;

      const isCurrent = requests.imports.begin(taskId);
      setImporting(taskId, true);
      try {
        await importSources(desktop, taskId, droppedPaths ?? await desktop.selectFiles(), isCurrent);
      } catch (error) {
        if (isCurrent()) notify(`添加失败：${errorMessage(error)}`, 'error');
      } finally {
        if (isCurrent()) setImporting(taskId, false);
      }
    },

    moveSource: (taskId, index, direction) => {
      editTask(store, taskId, (task) => {
        const nextIndex = index + direction;
        if (task.featureId !== 'video-merge' || !(index in task.sources) || !(nextIndex in task.sources)) return task;
        const sources = [...task.sources];
        [sources[index], sources[nextIndex]] = [sources[nextIndex], sources[index]];
        return { ...task, sources };
      });
    },

    removeSource: (taskId, index) => {
      editTask(store, taskId, (task) => (task.featureId === 'video-merge' && task.sources.length > 1
        ? { ...task, sources: task.sources.filter((_, sourceIndex) => sourceIndex !== index) }
        : task));
    },
  } satisfies Partial<WorkspaceActions>;
}
