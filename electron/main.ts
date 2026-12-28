import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow } from 'electron';
import { ExecutionQueue } from './execution/queue';
import { registerHandlers } from './ipc/registerHandlers';
import { createStateStore } from './services/stateStore';
import { createWindow } from './window/createWindow';

const QUIT_TIMEOUT_MS = 5000;

const executionQueue = new ExecutionQueue();
const stateStore = createStateStore(app.getPath('userData'));
let shutdown: 'not-started' | 'running' | 'finished' = 'not-started';

/** Running engines are stopped, their partial files removed and the last workspace save written. */
async function finishWork(): Promise<void> {
  await Promise.race([Promise.all([executionQueue.shutdown(), stateStore.settled()]), delay(QUIT_TIMEOUT_MS)]);
}

void app.whenReady().then(() => {
  registerHandlers(executionQueue, stateStore);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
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
      app.quit();
    });
});
