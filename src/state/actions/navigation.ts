import type { FeatureId } from '../../../shared/types';
import { getFeature, getPreset } from '../../domain/features';
import { selectedTasks } from '../selectors';
import type { WorkspaceActions, WorkspaceState } from '../types';
import { NO_TASKS, UNFILTERED, mainTab, requestPanel, type ActionContext } from './context';

function draftsIncluding(state: WorkspaceState, id: FeatureId): WorkspaceState['draftsByFeature'] {
  if (state.draftsByFeature[id]) return state.draftsByFeature;
  return { ...state.draftsByFeature, [id]: getPreset(getFeature(id), state.presetByFeature[id]).parameters };
}

export function createNavigationActions({ store }: ActionContext) {
  return {
    selectFeature: (id) => store.setState((state) => ({
      featureId: id,
      selectedIds: NO_TASKS,
      ...UNFILTERED,
      ...requestPanel(state, mainTab(id), false),
      draftsByFeature: draftsIncluding(state, id),
    })),

    openPanel: (tab, reveal) => store.setState((state) => requestPanel(state, tab, reveal)),

    editDraft: (tab) => store.setState((state) => ({
      selectedIds: NO_TASKS,
      ...requestPanel(state, tab ?? mainTab(state.featureId)),
    })),

    followGuide: () => store.setState((state) => ({
      selectedIds: selectedTasks(state)[0]?.featureId === state.featureId ? state.selectedIds : NO_TASKS,
      ...requestPanel(state, mainTab(state.featureId)),
    })),

    setFilter: (filter) => store.setState({ filter, selectedIds: NO_TASKS }),
    setQuery: (query) => store.setState({ query, selectedIds: NO_TASKS }),
    clearFilters: () => store.setState({ ...UNFILTERED, selectedIds: NO_TASKS }),
  } satisfies Partial<WorkspaceActions>;
}
