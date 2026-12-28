import path from 'node:path';
import { app, BrowserWindow, type WebContents } from 'electron';
import type { TaskEventChannel, TaskExecutionEvent } from '../../shared/ipc';
import type { ExecutionQueue } from '../execution/queue';
import { createCapabilityDetector } from '../services/capabilities';
import { selectAttachments, selectFiles, selectFolderFiles, selectOutputDirectory } from '../services/dialogs';
import { createEngines } from '../services/engines';
import { existingFiles } from '../services/files';
import { createInspector } from '../services/inspection';
import { previewMedia } from '../services/preview';
import { showItem } from '../services/showItem';
import type { StateStore } from '../services/stateStore';
import { fitWindow } from '../window/fitWindow';
import { handleRequests } from './handle';
import { isAbsolutePath, isFiniteNumber, isRecord } from './predicates';
import { isExecutionTask, isPathList } from './validation';

const taskEvents: TaskEventChannel = 'tasks:event';

function bundledEngineRoots(): string[] {
  return app.isPackaged ? [process.resourcesPath] : [path.join(app.getAppPath(), 'resources'), app.getAppPath()];
}

function eventSender(target: WebContents): (event: TaskExecutionEvent) => void {
  return (event) => {
    if (!target.isDestroyed()) target.send(taskEvents, event);
  };
}

export function registerHandlers(executionQueue: ExecutionQueue, stateStore: StateStore): void {
  const engines = createEngines(bundledEngineRoots());
  const detectCapabilities = createCapabilityDetector(engines);
  const inspectFile = createInspector(engines);

  handleRequests({
    'dialog:select-files': selectFiles,
    'dialog:select-folder-files': selectFolderFiles,
    'dialog:select-output-directory': selectOutputDirectory,
    'dialog:select-attachments': selectAttachments,

    'files:existing': (_event, paths) => {
      if (!isPathList(paths)) throw new Error('文件路径列表无效');
      return existingFiles(paths);
    },
    'storage:load-task-state': () => stateStore.load(),
    'storage:save-task-state': (_event, state) => stateStore.save(state),

    'engines:detect': (_event, refresh) => engines.detectAll(refresh === true),
    'ffmpeg:capabilities': (_event, refresh) => detectCapabilities(refresh === true),

    'media:inspect': (_event, filePath) => (
      isAbsolutePath(filePath) ? inspectFile(filePath) : { ok: false, error: '媒体文件路径无效' }
    ),
    'media:preview': (_event, filePath) => (
      isAbsolutePath(filePath) ? previewMedia(engines, filePath) : { ok: false, error: '预览文件路径无效' }
    ),

    'tasks:start': async (event, tasks) => {
      if (!Array.isArray(tasks) || !tasks.every(isExecutionTask)) return { accepted: false, error: '任务数据无效或包含不安全路径' };
      return executionQueue.start(tasks, await engines.executionTools(), eventSender(event.sender));
    },
    'tasks:cancel': (_event, taskId) => typeof taskId === 'string' && executionQueue.cancel(taskId),

    'shell:show-item': (_event, itemPath) => isAbsolutePath(itemPath) && showItem(itemPath),
    'window:fit-content': (event, request) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || window.isDestroyed()) return { applied: false, reason: 'window-missing' };
      if (!isRecord(request)) return { applied: false, reason: 'invalid-request' };
      const { width, height, reducedMotion } = request;
      if (!isFiniteNumber(width) || !isFiniteNumber(height)) return { applied: false, reason: 'invalid-size' };
      return fitWindow(window, { width, height, reducedMotion: reducedMotion === true });
    },
  });
}
