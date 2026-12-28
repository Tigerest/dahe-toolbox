import type { DesktopApi } from '../../shared/ipc';
import { LIMITS } from '../../shared/limits';
import { ENGINE_BY_FEATURE, type MediaTask, type PersistedTaskState, type TaskParameters } from '../../shared/types';
import { DEFAULT_PARAMETERS, defaultPresets, isFeatureId } from '../domain/features';
import { STATUS_LABELS, reserveTaskOutputs } from '../domain/queue';
import { isMkvTask } from '../domain/tasks';
import type { ActionContext } from './actions/context';
import { repairSavedChapters } from './savedChapters';
import type { WorkspaceState } from './types';

// Reading. The file may be damaged or come from an older version, so nothing in it is trusted.

const TEXT_FIELDS = ['id', 'featureName', 'presetId', 'presetName', 'outputPath', 'outputDirectory', 'createdAt'];
const OPTIONAL_FIELD_TYPES = { speed: 'string', etaSeconds: 'number', error: 'string', inspectionError: 'string' };
const PARAMETER_TYPES = Object.fromEntries(Object.entries(DEFAULT_PARAMETERS).map(([key, value]) => [key, typeof value]));

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isListOf<Item>(value: unknown, isItem: (item: unknown) => item is Item): value is Item[] {
  return Array.isArray(value) && value.every(isItem);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isTask(value: unknown): value is MediaTask {
  return isObject(value)
    && TEXT_FIELDS.every((field) => isText(value[field]))
    && isFeatureId(value.featureId)
    && Object.values<unknown>(ENGINE_BY_FEATURE).includes(value.engine)
    && isListOf(value.sources, isText) && value.sources.length > 0 && value.sources.length <= LIMITS.sourcesPerTask
    && isObject(value.parameters)
    && isText(value.status) && Object.hasOwn(STATUS_LABELS, value.status)
    && Number.isFinite(value.progress);
}

/** Drops fields of the wrong type. Unknown fields stay, so an older app does not erase what a newer one saved. */
function withoutMistypedFields<Saved extends object>(saved: Saved, types: Record<string, string>): Saved {
  const usable = Object.entries(saved).filter(([key, value]) => !Object.hasOwn(types, key) || typeof value === types[key]);
  return Object.fromEntries(usable) as Saved;
}

function restoreParameters(saved: object): TaskParameters {
  return { ...DEFAULT_PARAMETERS, ...withoutMistypedFields(saved, PARAMETER_TYPES) };
}

function hasResources(task: MediaTask): boolean {
  return isListOf(task.sourceInfo, isObject) && task.sourceInfo.length > 0
    && isListOf(task.trackOptions, isObject)
    && (task.engine !== 'mkvmerge' || (isListOf(task.attachmentOptions, isObject) && isListOf(task.chapterEditions, isObject)));
}

function requeueInterrupted(task: MediaTask): MediaTask {
  return task.status === 'running' ? { ...task, status: 'queued', progress: 0, error: '上次运行被中断，已恢复为等待状态' } : task;
}

/** Marks MKV tasks without usable tracks, attachments or chapters to be read again. */
function rereadMissingResources(task: MediaTask): MediaTask {
  if (!isMkvTask(task) || hasResources(task)) return task;
  return {
    ...task,
    inspectionStatus: 'loading',
    sourceInfo: undefined,
    trackOptions: undefined,
    attachmentOptions: undefined,
    chapterEditions: undefined,
  };
}

function restoreTask(saved: MediaTask): MediaTask {
  return rereadMissingResources(requeueInterrupted({
    ...withoutMistypedFields(saved, OPTIONAL_FIELD_TYPES),
    engine: ENGINE_BY_FEATURE[saved.featureId],
    parameters: restoreParameters(saved.parameters),
    previousOutputs: Array.isArray(saved.previousOutputs) ? saved.previousOutputs.filter(isText) : undefined,
  }));
}

/** The usable parts of a saved workspace. Whatever is missing keeps its current value. */
export function restoreWorkspace(saved: unknown): Partial<WorkspaceState> {
  if (!isObject(saved)) return {};
  const restored: Partial<WorkspaceState> = {};
  if (Array.isArray(saved.tasks)) {
    const tasks = saved.tasks.filter(isTask).map(restoreTask);
    restored.tasks = saved.plainChapterTitles ? tasks : tasks.map(repairSavedChapters);
  }
  if (isFeatureId(saved.selectedFeatureId)) restored.featureId = saved.selectedFeatureId;
  if (isObject(saved.selectedPresetByFeature)) {
    const presets = Object.entries(saved.selectedPresetByFeature).filter(([, presetId]) => isText(presetId));
    restored.presetByFeature = { ...defaultPresets(), ...Object.fromEntries(presets) };
  }
  if (isObject(saved.draftsByFeature)) {
    const drafts = Object.entries(saved.draftsByFeature).flatMap(([id, draft]) => (isObject(draft) ? [[id, restoreParameters(draft)]] : []));
    restored.draftsByFeature = Object.fromEntries(drafts);
  }
  if (isText(saved.outputDirectory)) restored.outputDirectory = saved.outputDirectory;
  return restored;
}

export async function loadWorkspace({ store, desktop, notify, inspectTasks }: ActionContext): Promise<void> {
  try {
    const restored = restoreWorkspace(await desktop?.loadTaskState());
    store.setState(({ tasks }) => ({
      ...restored,
      // Files may already have been added while the saved workspace was being read.
      tasks: [...(restored.tasks ?? []), ...reserveTaskOutputs(tasks, restored.tasks ?? [])],
      hydrated: true,
    }));
    await inspectTasks(restored.tasks?.filter((task) => task.inspectionStatus === 'loading') ?? []);
  } catch (error) {
    store.setState({ hydrated: true });
    notify(`工作区初始化失败：${String(error)}`, 'error');
  }
}

// Writing

const AUTOSAVE_DELAY = 350;
const SAVED_FIELDS = ['tasks', 'featureId', 'presetByFeature', 'draftsByFeature', 'outputDirectory'] as const satisfies Array<keyof WorkspaceState>;

function toSavedWorkspace(state: WorkspaceState): PersistedTaskState {
  return {
    version: 1,
    plainChapterTitles: true,
    tasks: state.tasks,
    selectedFeatureId: state.featureId,
    selectedPresetByFeature: state.presetByFeature,
    draftsByFeature: state.draftsByFeature,
    outputDirectory: state.outputDirectory,
  };
}

/** Saves shortly after each change, once the saved workspace was read. */
export function startAutosave({ store, notify }: ActionContext, desktop: DesktopApi): () => void {
  let scheduled: WorkspaceState | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failureShown = false;

  const save = async () => {
    timer = undefined;
    try {
      const result = await desktop.saveTaskState(toSavedWorkspace(store.getState()));
      store.setState({ saveStatus: result.ok ? '工作区已自动保存' : '自动保存失败' });
      if (!result.ok && !failureShown) notify(`任务状态保存失败：${result.error}`, 'error');
      failureShown = !result.ok;
    } catch (error) {
      store.setState({ saveStatus: '自动保存失败' });
      notify(`自动保存失败：${String(error)}`, 'error');
    }
  };

  const scheduleIfChanged = () => {
    const state = store.getState();
    const previous = scheduled;
    if (!state.hydrated || (previous && SAVED_FIELDS.every((field) => state[field] === previous[field]))) return;
    scheduled = state;
    clearTimeout(timer);
    timer = setTimeout(() => void save(), AUTOSAVE_DELAY);
    store.setState({ saveStatus: '正在保存…' });
  };

  /** The main process still writes what it receives before the window is gone. */
  const saveBeforeClosing = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    void save();
  };

  scheduleIfChanged();
  const unsubscribe = store.subscribe(scheduleIfChanged);
  globalThis.addEventListener?.('beforeunload', saveBeforeClosing);
  return () => {
    unsubscribe();
    globalThis.removeEventListener?.('beforeunload', saveBeforeClosing);
    clearTimeout(timer);
  };
}
