import path from 'node:path';
import { app, BrowserWindow, type WebContents } from 'electron';
import { isAppPage, type PageLocation } from './navigation';
import { MINIMUM_WINDOW_SIZE } from './sizing';

const BACKGROUND_COLOR = '#0b0f14';

function logProblems(contents: WebContents): void {
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    if (isMainFrame) console.error('[renderer] load failed', { errorCode, errorDescription, validatedUrl });
  });
  contents.on('preload-error', (_event, preloadPath, error) => {
    console.error('[renderer] preload failed', { preloadPath, error });
  });
  contents.on('render-process-gone', (_event, details) => {
    console.error('[renderer] process gone', details);
  });
  contents.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    if (level === 'warning' || level === 'error') console.error('[renderer] console', { level, message, line: lineNumber, sourceId });
  });
}

function keepOnPage(contents: WebContents, page: PageLocation): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => {
    if (!isAppPage(event.url, page)) event.preventDefault();
  });
}

export function createWindow(): void {
  const page: PageLocation = {
    developmentUrl: process.env.VITE_DEV_SERVER_URL,
    filePath: path.join(app.getAppPath(), 'dist', 'index.html'),
  };
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: MINIMUM_WINDOW_SIZE.width,
    minHeight: MINIMUM_WINDOW_SIZE.height,
    backgroundColor: BACKGROUND_COLOR,
    title: '大河工具箱',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: BACKGROUND_COLOR,
      symbolColor: '#cbd5e1',
      height: 44,
    },
    webPreferences: {
      preload: path.join(app.getAppPath(), 'dist-electron', 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  logProblems(window.webContents);
  keepOnPage(window.webContents, page);

  if (process.env.MEDIA_FORGE_DEVTOOLS === '1') {
    window.webContents.once('did-finish-load', () => window.webContents.openDevTools({ mode: 'detach' }));
  }
  const loading = page.developmentUrl ? window.loadURL(page.developmentUrl) : window.loadFile(page.filePath);
  loading.catch((error: unknown) => console.error('[renderer] page did not load', error));
}
