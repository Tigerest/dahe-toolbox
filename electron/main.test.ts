import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerHandlers } from './ipc/registerHandlers';
import { removeAbandonedCopies } from './services/portableCopies';
import { createWindow } from './window/createWindow';

const electron = vi.hoisted(() => ({ app: undefined as unknown as FakeApp, windows: [] as FakeWindow[] }));
const shutdown = vi.hoisted(() => vi.fn());
const showErrorBox = vi.hoisted(() => vi.fn());
const portable = vi.hoisted(() => ({ program: undefined as string | undefined }));

vi.mock('electron', () => ({
  get app() { return electron.app; },
  BrowserWindow: { getAllWindows: () => electron.windows },
  dialog: { showErrorBox },
}));
vi.mock('./ipc/registerHandlers', () => ({ registerHandlers: vi.fn() }));
vi.mock('./window/createWindow', () => ({ createWindow: vi.fn() }));
vi.mock('./services/portableCopies', () => ({
  get portableProgram() { return portable.program; },
  removeAbandonedCopies: vi.fn(async () => undefined),
}));
vi.mock('./services/stateStore', () => ({ createStateStore: () => ({ settled: async () => undefined }) }));
vi.mock('./execution/queue', () => ({ ExecutionQueue: class { shutdown = shutdown; } }));

class FakeApp extends EventEmitter {
  constructor(private readonly isFirst: boolean) { super(); }
  requestSingleInstanceLock = () => this.isFirst;
  whenReady = async () => undefined;
  getPath = () => 'C:\\Profile';
  quit = vi.fn();
  relaunch = vi.fn();
}

interface FakeWindow {
  isMinimized: () => boolean;
  restore: () => void;
  focus: () => void;
  webContents: { isCrashed: () => boolean; reload: () => void };
}

function openWindow({ isMinimized = false, isCrashed = false }): FakeWindow {
  const window = {
    isMinimized: () => isMinimized,
    restore: vi.fn(),
    focus: vi.fn(),
    webContents: { isCrashed: () => isCrashed, reload: vi.fn() },
  };
  electron.windows = [window];
  return window;
}

async function start(isFirst: boolean): Promise<FakeApp> {
  electron.app = new FakeApp(isFirst);
  vi.resetModules();
  await import('./main');
  await vi.dynamicImportSettled();
  return electron.app;
}

beforeEach(() => {
  electron.windows = [];
  portable.program = undefined;
  showErrorBox.mockReset();
  vi.mocked(removeAbandonedCopies).mockClear();
  shutdown.mockReset().mockResolvedValue(undefined);
  vi.mocked(createWindow).mockReset();
  vi.mocked(registerHandlers).mockReset();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

describe('the first start', () => {
  it('opens a window and removes old copies', async () => {
    await start(true);
    expect(createWindow).toHaveBeenCalledOnce();
    expect(removeAbandonedCopies).toHaveBeenCalledOnce();
  });

  it.each([true, false])('brings its window to the front when the program is started again (minimised: %s)', async (isMinimized) => {
    const app = await start(true);
    const window = openWindow({ isMinimized });
    app.emit('second-instance');
    expect(window.restore).toHaveBeenCalledTimes(isMinimized ? 1 : 0);
    expect(window.focus).toHaveBeenCalledOnce();
    expect(window.webContents.reload).not.toHaveBeenCalled();
  });

  it('loads a page again that has crashed', async () => {
    const app = await start(true);
    const window = openWindow({ isCrashed: true });
    app.emit('second-instance');
    expect(window.webContents.reload).toHaveBeenCalledOnce();
  });

  it('finishes its work before it ends', async () => {
    const app = await start(true);
    let finish = () => {};
    shutdown.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const preventDefault = vi.fn();
    app.emit('will-quit', { preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(app.quit).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalledOnce());
    expect(app.relaunch).not.toHaveBeenCalled();
  });

  it.each([
    { program: undefined, options: {} },
    { program: 'D:\\Portable.exe', options: { execPath: 'D:\\Portable.exe', args: process.argv.slice(1) } },
  ])('starts anew at the end when the program was started again while closing (portable: $program)', async ({ program, options }) => {
    portable.program = program;
    const app = await start(true);
    app.emit('will-quit', { preventDefault: vi.fn() });
    app.emit('second-instance');
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalledOnce());
    expect(app.relaunch).toHaveBeenCalledExactlyOnceWith(options);
  });

  it('does not start anew because of a second start before the window was there', async () => {
    const app = await start(true);
    app.emit('second-instance');
    app.emit('will-quit', { preventDefault: vi.fn() });
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalledOnce());
    expect(app.relaunch).not.toHaveBeenCalled();
  });
});

it('ends at once when the program is already running', async () => {
  const app = await start(false);
  expect(app.quit).toHaveBeenCalledOnce();
  expect(createWindow).not.toHaveBeenCalled();
  expect(registerHandlers).not.toHaveBeenCalled();
  expect(app.eventNames()).toEqual([]);
  expect(showErrorBox).not.toHaveBeenCalled();
});

it('says so when the running program does not answer', async () => {
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValueOnce(now).mockReturnValueOnce(now + 20_000);
  const app = await start(false);
  expect(showErrorBox).toHaveBeenCalledExactlyOnceWith('大河工具箱没有响应', expect.stringContaining('请在任务管理器里结束它'));
  expect(app.quit).toHaveBeenCalledOnce();
});
