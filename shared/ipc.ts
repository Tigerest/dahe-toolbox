import type { ExecutionTask, MediaSourceInfo, PersistedTaskState } from './types';

export type EngineName = 'ffmpeg' | 'ffprobe' | 'mpv' | 'mkvmerge' | 'mkvextract' | 'mkvpropedit';

export interface EngineStatus {
  name: EngineName;
  state: 'ready' | 'missing' | 'error';
  source?: 'bundled' | 'system';
  path?: string;
  version?: string;
  error?: string;
}

export interface HardwareStatus {
  compiled: boolean;
  available: boolean;
  error?: string;
}

export interface FfmpegCapabilities {
  state: 'ready' | 'missing' | 'error';
  path?: string;
  encoders: string[];
  hardware: Record<string, HardwareStatus>;
  fallbacks?: Record<string, string>;
  error?: string;
}

/** Every task ends with exactly one `complete`, `failed` or `cancelled` event. */
export type TaskExecutionEvent = { taskId: string } & (
  | { type: 'status'; status: 'running' | 'cancelled' }
  | { type: 'progress'; progress: number; speed?: string; etaSeconds?: number }
  | { type: 'complete' }
  | { type: 'failed'; error: string }
);

export type Outcome<Value extends object = object> = ({ ok: true } & Value) | { ok: false; error: string };
export type StartResult = { accepted: true } | { accepted: false; error: string };

export interface AttachmentFile {
  path: string;
  size: number;
}

export interface FitWindowRequest {
  width: number;
  height: number;
  reducedMotion: boolean;
}

export interface FitWindowResult {
  applied: boolean;
  reason?: string;
  bounds?: { x: number; y: number; width: number; height: number };
}

/**
 * Every request the renderer can make. The preload script and the main process are
 * both typed against this map, so a renamed channel or a changed payload is a
 * compile error. The sandboxed preload cannot load local modules at run time,
 * which is why this is a type and not a table of constants.
 */
export interface IpcContract {
  'dialog:select-files': { args: []; result: string[] };
  'dialog:select-folder-files': { args: []; result: string[] };
  'dialog:select-output-directory': { args: []; result: string | null };
  'dialog:select-attachments': { args: []; result: AttachmentFile[] };
  'files:existing': { args: [paths: string[]]; result: string[] };
  'storage:load-task-state': { args: []; result: PersistedTaskState | null };
  'storage:save-task-state': { args: [state: PersistedTaskState]; result: Outcome };
  'engines:detect': { args: [refresh?: boolean]; result: EngineStatus[] };
  'ffmpeg:capabilities': { args: [refresh?: boolean]; result: FfmpegCapabilities };
  'media:inspect': { args: [filePath: string]; result: Outcome<{ info: MediaSourceInfo }> };
  'media:preview': { args: [filePath: string]; result: Outcome };
  'tasks:start': { args: [tasks: ExecutionTask[]]; result: StartResult };
  'tasks:cancel': { args: [taskId: string]; result: boolean };
  'shell:show-item': { args: [filePath: string]; result: boolean };
  'window:fit-content': { args: [request: FitWindowRequest]; result: FitWindowResult };
}

export type IpcChannel = keyof IpcContract;
export type TaskEventChannel = 'tasks:event';

type Invoke<Channel extends IpcChannel> = (...args: IpcContract[Channel]['args']) => Promise<IpcContract[Channel]['result']>;

/** The API exposed on `window.desktopApi`. */
export interface DesktopApi {
  selectFiles: Invoke<'dialog:select-files'>;
  selectFolderFiles: Invoke<'dialog:select-folder-files'>;
  selectOutputDirectory: Invoke<'dialog:select-output-directory'>;
  selectAttachments: Invoke<'dialog:select-attachments'>;
  existingFiles: Invoke<'files:existing'>;
  loadTaskState: Invoke<'storage:load-task-state'>;
  saveTaskState: Invoke<'storage:save-task-state'>;
  detectEngines: Invoke<'engines:detect'>;
  detectFfmpegCapabilities: Invoke<'ffmpeg:capabilities'>;
  inspectMedia: Invoke<'media:inspect'>;
  previewMedia: Invoke<'media:preview'>;
  startTasks: Invoke<'tasks:start'>;
  cancelTask: Invoke<'tasks:cancel'>;
  showItem: Invoke<'shell:show-item'>;
  fitWindow: Invoke<'window:fit-content'>;
  getPathForFile(file: File): string;
  onTaskEvent(listener: (event: TaskExecutionEvent) => void): () => void;
}
