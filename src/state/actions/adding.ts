import { LIMITS } from '../../../shared/limits';
import { reserveTaskOutputs } from '../../domain/queue';
import { createTasks } from '../../domain/tasks';
import { currentFeature, currentPreset, draftParameters } from '../selectors';
import type { WorkspaceActions } from '../types';
import { UNFILTERED, mainTab, requestPanel, type ActionContext } from './context';

export function createAddingActions({ store, desktop, notify, inspectTasks }: ActionContext) {
  const addPaths = (paths: string[]) => {
    if (!paths.length) return;
    const state = store.getState();
    const preset = currentPreset(state);
    const added = createTasks({
      feature: currentFeature(state),
      preset,
      parameters: draftParameters(state),
      inputPaths: paths,
      outputDirectory: state.outputDirectory,
    });
    if (!added.length) {
      notify('没有识别到可以加入的文件。', 'warning');
      return;
    }
    if (added.some((task) => task.sources.length > LIMITS.sourcesPerTask)) {
      notify(`单个任务最多添加 ${LIMITS.sourcesPerTask} 个输入文件，请分批添加。`, 'warning');
      return;
    }
    store.setState({
      tasks: [...state.tasks, ...reserveTaskOutputs(added, state.tasks)],
      selectedIds: new Set([added[0].id]),
      ...UNFILTERED,
      ...requestPanel(state, mainTab(state.featureId)),
    });
    void inspectTasks(added);
    notify(`已使用“${preset.name}”创建 ${added.length} 个任务。`);
  };

  return {
    addPaths,

    addFiles: async () => {
      if (!desktop) {
        notify('请在桌面应用中添加本地文件。', 'warning');
        return;
      }
      try {
        addPaths(await desktop.selectFiles());
      } catch (error) {
        notify(`添加文件失败：${String(error)}`, 'error');
      }
    },

    addFolder: async () => {
      if (!desktop) {
        notify('请在桌面应用中添加本地文件夹。', 'warning');
        return;
      }
      try {
        addPaths(await desktop.selectFolderFiles());
      } catch (error) {
        notify(`读取文件夹失败：${String(error)}`, 'error');
      }
    },
  } satisfies Partial<WorkspaceActions>;
}
