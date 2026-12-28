import type { EngineStatus, FfmpegCapabilities } from '../../shared/ipc';
import type {
  FeatureId,
  MediaTask,
  MkvAttachmentOption,
  MkvChapterEdition,
  MkvTrackOption,
  TaskParameters,
} from '../../shared/types';
import type { ParameterTab } from '../domain/featureUi';
import type { TaskFilter } from '../domain/queue';

export interface Toast {
  message: string;
  kind: 'ok' | 'warning' | 'error';
}

/** Asks the parameter panel to show a tab. The sequence makes repeated requests for the same tab distinct. */
export interface PanelRequest {
  tab: ParameterTab;
  sequence: number;
  reveal: boolean;
}

export interface WorkspaceState {
  /** False in an ordinary browser, where the interface renders but nothing can be processed. */
  desktop: boolean;
  /** False until the saved workspace was read. Nothing is saved before that, so a slow start cannot erase it. */
  hydrated: boolean;
  featureId: FeatureId;
  presetByFeature: Record<FeatureId, string>;
  /** Parameters for the next files added, per feature. Missing entries fall back to the preset. */
  draftsByFeature: Partial<Record<FeatureId, TaskParameters>>;
  /** Empty means "next to each source file". */
  outputDirectory: string;

  tasks: MediaTask[];
  selectedIds: ReadonlySet<string>;
  /** Tasks handed to the main process whose final event has not arrived. */
  submittedIds: ReadonlySet<string>;
  /** Tasks with sources being read right now. */
  importingIds: ReadonlySet<string>;
  resetting: boolean;
  /** The last removed tasks, kept for undo. */
  removedTasks: MediaTask[];
  filter: TaskFilter;
  query: string;

  engines: EngineStatus[];
  capabilities?: FfmpegCapabilities;
  /** `pending` before the first detection finished; `checking` while a manual refresh runs. */
  engineCheck: 'pending' | 'checking' | 'done';

  saveStatus: string;
  toast: Toast | null;
  panelRequest: PanelRequest;
}

export interface WorkspaceActions {
  // Navigation and defaults for new tasks
  selectFeature(id: FeatureId): void;
  openPanel(tab: ParameterTab, reveal?: boolean): void;
  /** Clears the selection and shows the parameters for new tasks. */
  editDraft(tab?: ParameterTab): void;
  /** Jumps to the settings named by the current feature's guide. */
  followGuide(): void;
  setFilter(filter: TaskFilter): void;
  setQuery(query: string): void;
  clearFilters(): void;
  chooseOutputDirectory(): Promise<void>;
  resetOutputDirectory(): void;
  changeDraftPreset(presetId: string): void;

  // Queue
  addFiles(): Promise<void>;
  addFolder(): Promise<void>;
  addPaths(paths: string[]): void;
  toggleTask(id: string, additive: boolean): void;
  toggleVisibleTasks(): void;
  removeTasks(ids: string[]): void;
  removeSelected(): void;
  clearCompleted(): void;
  undoRemoval(): void;
  duplicateTask(id: string): void;
  /** Queues failed, cancelled or paused tasks again. Defaults to the selection. */
  retryTasks(ids?: string[]): void;
  /** Reopens completed tasks for editing under new output names. Defaults to the selection. */
  resetCompleted(ids?: string[]): Promise<void>;
  start(selectedOnly: boolean): Promise<void>;
  cancelTask(id: string): Promise<void>;
  previewTask(id: string): Promise<void>;
  showOutput(id: string): Promise<void>;

  // Parameters: apply to the selected tasks, or to the draft when nothing is selected
  changeParameters(patch: Partial<TaskParameters>): void;
  resetParameters(): void;
  changePreset(presetId: string): void;
  changeOutputDirectory(): Promise<void>;

  // Contents of a single task
  inspectTask(taskId: string): Promise<void>;
  addSources(taskId: string, paths?: string[]): Promise<void>;
  moveSource(taskId: string, index: number, direction: -1 | 1): void;
  removeSource(taskId: string, index: number): void;
  changeTrack(taskId: string, trackKey: string, patch: Partial<MkvTrackOption>): void;
  selectTracks(taskId: string, isSelected: (track: MkvTrackOption) => boolean): void;
  addAttachments(taskId: string): Promise<void>;
  replaceAttachment(taskId: string, attachmentKey: string): Promise<void>;
  changeAttachment(taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>): void;
  removeAttachment(taskId: string, attachmentKey: string): void;
  changeChapters(taskId: string, editions: MkvChapterEdition[]): void;

  // Application
  refreshEngines(): Promise<void>;
  notify(message: string, kind?: Toast['kind']): void;
  dismissToast(): void;
}

export interface Workspace {
  getState(): WorkspaceState;
  subscribe(listener: () => void): () => void;
  actions: WorkspaceActions;
  /** Loads the saved workspace, starts engine detection, autosave and task events. Returns a stop function. */
  start(): () => void;
}
