import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, dialog } from 'electron';
import { ExecutionQueue } from './execution/queue';
import { registerHandlers } from './ipc/registerHandlers';
import { portableProgram, removeAbandonedCopies } from './services/portableCopies';
import { createStateStore } from './services/stateStore';
import { createWindow } from './window/createWindow';

const QUIT_TIMEOUT_MS = 5000;
/** A running copy answers within a moment. Electron gives up on one that hangs after 20 seconds. */
const ANSWER_TIMEOUT_MS = 10_000;

function run(): void {
  const executionQueue = new ExecutionQueue();
  const stateStore = createStateStore(app.getPath('userData'));
  let shutdown: 'not-started' | 'running' | 'finished' = 'not-started';
  let startAgain = false;

  /** Running engines are stopped, their partial files removed and the last workspace save written. */
  const finishWork = async () => {
    await Promise.race([Promise.all([executionQueue.shutdown(), stateStore.settled()]), delay(QUIT_TIMEOUT_MS)]);
  };

  void app.whenReady().then(() => {
    registerHandlers(executionQueue, stateStore);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
    removeAbandonedCopies().catch((error: unknown) => console.error('[main] old copies were not removed', error));
  });

  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows().at(0);
    // The last window can already be closed while a running task is being stopped.
    if (!window) startAgain = shutdown !== 'not-started';
    if (window?.isMinimized()) window.restore();
    // A page that has crashed stays blank until it is loaded again.
    if (window?.webContents.isCrashed()) window.webContents.reload();
    window?.focus();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  // `will-quit` follows the closing of all windows, so no page can start or save anything after this point.
  app.on('will-quit', (event) => {
    if (shutdown === 'finished') return;
    event.preventDefault();
    if (shutdown === 'running') return;
    shutdown = 'running';
    void finishWork()
      .catch((error: unknown) => console.error('[main] shutdown failed', error))
      .finally(() => {
        shutdown = 'finished';
        if (startAgain) app.relaunch(portableProgram ? { execPath: portableProgram, args: process.argv.slice(1) } : {});
        app.quit();
      });
  });
}

// Two running copies would overwrite each other's saved tasks. The first one hears of the second and comes to the front.
const askedAt = Date.now();
if (app.requestSingleInstanceLock()) {
  run();
} else {
  console.info('[main] The program is already running.');
  if (Date.now() - askedAt > ANSWER_TIMEOUT_MS) {
    dialog.showErrorBox('大河工具箱没有响应', '已经打开的大河工具箱没有响应。请在任务管理器里结束它，再重新打开。');
  }
  app.quit();
}
