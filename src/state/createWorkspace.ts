import type { DesktopApi } from '../../shared/ipc';
import { defaultPresets } from '../domain/features';
import { createAddingActions } from './actions/adding';
import { createApplicationActions, detectEngines } from './actions/application';
import { NO_TASKS, UNFILTERED, type ActionContext } from './actions/context';
import { createInspector } from './actions/inspection';
import { createNavigationActions } from './actions/navigation';
import { createNotificationActions } from './actions/notifications';
import { createParameterActions } from './actions/parameters';
import { createQueueActions } from './actions/queue';
import { createRequestTracker } from './actions/requests';
import { createResetActions } from './actions/reset';
import { createResourceActions } from './actions/resources';
import { createRunActions } from './actions/run';
import { createSourceActions } from './actions/sources';
import { loadWorkspace, startAutosave } from './persistence';
import { createStore } from './store';
import { followTaskEvents } from './taskEvents';
import type { Workspace, WorkspaceState } from './types';

function initialState(desktop: boolean): WorkspaceState {
  return {
    desktop,
    hydrated: false,
    featureId: 'video-transcode',
    presetByFeature: defaultPresets(),
    draftsByFeature: {},
    outputDirectory: '',
    tasks: [],
    selectedIds: NO_TASKS,
    submittedIds: NO_TASKS,
    importingIds: NO_TASKS,
    resetting: false,
    removedTasks: [],
    ...UNFILTERED,
    engines: [],
    engineCheck: 'pending',
    saveStatus: '正在加载工作区…',
    toast: null,
    panelRequest: { tab: 'preset', sequence: 0, reveal: false },
  };
}

/** The state and actions behind the whole interface. Without a desktop everything can be tried, but nothing is processed or saved. */
export function createWorkspace(desktop?: DesktopApi): Workspace {
  const store = createStore(initialState(!!desktop));
  const notifications = createNotificationActions(store);
  const requests = { inspections: createRequestTracker(), imports: createRequestTracker(), resets: createRequestTracker() };
  const context: ActionContext = {
    store,
    desktop,
    notify: notifications.notify,
    inspectTasks: createInspector({ store, desktop, requests }),
    requests,
  };
  let loaded = false;

  return {
    getState: store.getState,
    subscribe: store.subscribe,
    actions: {
      ...notifications,
      ...createNavigationActions(context),
      ...createAddingActions(context),
      ...createQueueActions(context),
      ...createResetActions(context),
      ...createRunActions(context),
      ...createParameterActions(context),
      ...createSourceActions(context),
      ...createResourceActions(context),
      ...createApplicationActions(context),
    },

    // React StrictMode starts, stops and starts again on mount. Loading and engine detection therefore run once per
    // workspace and still finish after a stop; only the event listener and autosave open and close with each start.
    start: () => {
      const stopEvents = desktop && followTaskEvents(context, desktop);
      const stopAutosave = desktop && startAutosave(context, desktop);
      if (!loaded) {
        loaded = true;
        void loadWorkspace(context);
        detectEngines(context, false).catch((error) => context.notify(`工作区初始化失败：${String(error)}`, 'error'));
      }
      return () => {
        stopEvents?.();
        stopAutosave?.();
      };
    },
  };
}
