import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('desktopApi', {
  selectFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:select-files'),
  selectFolderFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:select-folder-files'),
  selectOutputDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:select-output-directory'),
  selectAttachments: (): Promise<Array<{ path: string; size: number }>> => ipcRenderer.invoke('dialog:select-attachments'),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  existingFiles: (paths: string[]): Promise<string[]> => ipcRenderer.invoke('files:existing', paths),
  loadTaskState: (): Promise<unknown> => ipcRenderer.invoke('storage:load-task-state'),
  saveTaskState: (value: unknown): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('storage:save-task-state', value),
  detectEngines: (): Promise<unknown> => ipcRenderer.invoke('engines:detect'),
  detectFfmpegCapabilities: (): Promise<unknown> => ipcRenderer.invoke('ffmpeg:capabilities'),
  inspectMedia: (filePath: string): Promise<unknown> => ipcRenderer.invoke('media:inspect', filePath),
  startTasks: (tasks: unknown[]): Promise<{ accepted: boolean; error?: string }> => ipcRenderer.invoke('tasks:start', tasks),
  cancelTask: (taskId: string): Promise<boolean> => ipcRenderer.invoke('tasks:cancel', taskId),
  previewMedia: (filePath: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('media:preview', filePath),
  onTaskEvent: (listener: (event: unknown) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, taskEvent: unknown) => listener(taskEvent);
    ipcRenderer.on('tasks:event', handler);
    return () => ipcRenderer.removeListener('tasks:event', handler);
  },
  showItem: (filePath: string): Promise<boolean> => ipcRenderer.invoke('shell:show-item', filePath),
  fitWindow: (request: { width: number; height: number; reducedMotion: boolean }): Promise<unknown> => ipcRenderer.invoke('window:fit-content', request),
});
