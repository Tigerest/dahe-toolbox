import type { MediaTask, TaskParameters } from '../../../shared/types';
import { getFeature, getPreset } from '../../domain/features';
import { applyPreset, parametersForPreset, relocateTask, restorePreset, updateReserved } from '../../domain/queue';
import { withParameters } from '../../domain/tasks';
import { currentFeature, isEditable, panelTarget, selectedTasks } from '../selectors';
import type { WorkspaceActions, WorkspaceState } from '../types';
import { NO_TASKS, type ActionContext } from './context';

function withDraft(state: WorkspaceState, parameters: TaskParameters): Pick<WorkspaceState, 'draftsByFeature'> {
  return { draftsByFeature: { ...state.draftsByFeature, [state.featureId]: parameters } };
}

/** Changes the selected tasks and gives each a free output name. */
function withSelectedTasks(state: WorkspaceState, change: (task: MediaTask) => MediaTask): Pick<WorkspaceState, 'tasks'> {
  return { tasks: updateReserved(state.tasks, (task) => state.selectedIds.has(task.id), change) };
}

/** Settings of the selected tasks, and the defaults that new tasks start with. */
export function createParameterActions({ store, desktop, notify }: ActionContext) {
  const changeDraftPreset = (presetId: string) => store.setState((state) => {
    const preset = getPreset(currentFeature(state), presetId);
    return {
      presetByFeature: { ...state.presetByFeature, [state.featureId]: preset.id },
      ...withDraft(state, parametersForPreset(state.featureId, preset.parameters, state.draftsByFeature[state.featureId])),
      selectedIds: NO_TASKS,
    };
  });

  const chooseOutputDirectory = async () => {
    try {
      const directory = await desktop?.selectOutputDirectory();
      if (directory) store.setState({ outputDirectory: directory });
    } catch (error) {
      notify(`选择目录失败：${String(error)}`, 'error');
    }
  };

  return {
    changeDraftPreset,
    chooseOutputDirectory,
    resetOutputDirectory: () => store.setState({ outputDirectory: '' }),

    changeParameters: (patch) => {
      const state = store.getState();
      const { task: selected, parameters, restriction } = panelTarget(state);
      if (restriction) return;
      if (!selected) {
        store.setState(withDraft(state, { ...parameters, ...patch }));
        return;
      }
      store.setState({
        tasks: state.tasks.map((task) => (state.selectedIds.has(task.id) ? withParameters(task, { ...task.parameters, ...patch }) : task)),
      });
    },

    resetParameters: () => {
      const state = store.getState();
      const { task: selected, preset, restriction } = panelTarget(state);
      if (restriction) return;
      store.setState(selected
        ? withSelectedTasks(state, (task) => restorePreset(task, getPreset(getFeature(task.featureId), task.presetId)))
        : withDraft(state, preset.parameters));
      notify('已恢复当前预设参数。');
    },

    changePreset: (presetId) => {
      const state = store.getState();
      const { task: selected, feature, restriction } = panelTarget(state);
      if (!selected) {
        changeDraftPreset(presetId);
        return;
      }
      if (restriction) return;
      const preset = getPreset(feature, presetId);
      store.setState(withSelectedTasks(state, (task) => applyPreset(task, preset)));
      notify('已将预设应用到所选任务。');
    },

    changeOutputDirectory: async () => {
      const before = store.getState();
      const targets = selectedTasks(before);
      if (!targets.length) {
        await chooseOutputDirectory();
        return;
      }
      if (!targets.every((task) => isEditable(before, task))) return;
      try {
        const directory = await desktop?.selectOutputDirectory();
        if (!directory) return;
        // The folder was asked for these tasks, even if the selection changed while the dialog was open.
        store.setState((state) => ({
          tasks: updateReserved(
            state.tasks,
            (task) => before.selectedIds.has(task.id) && isEditable(state, task),
            (task) => relocateTask(task, directory),
          ),
        }));
        notify('已更新所选任务的输出目录。');
      } catch (error) {
        notify(`更改输出目录失败：${String(error)}`, 'error');
      }
    },
  } satisfies Partial<WorkspaceActions>;
}
