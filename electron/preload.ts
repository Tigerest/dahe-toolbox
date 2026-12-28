import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopApi, IpcChannel, IpcContract, TaskEventChannel, TaskExecutionEvent } from '../shared/ipc';

// Sandboxed preload scripts cannot require local modules: import types only here.

function request<Channel extends IpcChannel>(channel: Channel) {
  return (...args: IpcContract[Channel]['args']): Promise<IpcContract[Channel]['result']> => ipcRenderer.invoke(channel, ...args);
}

const taskEvents: TaskEventChannel = 'tasks:event';

const desktopApi: DesktopApi = {
  selectFiles: request('dialog:select-files'),
  selectFolderFiles: request('dialog:select-folder-files'),
  selectOutputDirectory: request('dialog:select-output-directory'),
  selectAttachments: request('dialog:select-attachments'),
  existingFiles: request('files:existing'),
  loadTaskState: request('storage:load-task-state'),
  saveTaskState: request('storage:save-task-state'),
  detectEngines: request('engines:detect'),
  detectFfmpegCapabilities: request('ffmpeg:capabilities'),
  inspectMedia: request('media:inspect'),
  previewMedia: request('media:preview'),
  startTasks: request('tasks:start'),
  cancelTask: request('tasks:cancel'),
  showItem: request('shell:show-item'),
  fitWindow: request('window:fit-content'),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onTaskEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, taskEvent: TaskExecutionEvent) => listener(taskEvent);
    ipcRenderer.on(taskEvents, handler);
    return () => ipcRenderer.removeListener(taskEvents, handler);
  },
};

contextBridge.exposeInMainWorld('desktopApi', desktopApi);
