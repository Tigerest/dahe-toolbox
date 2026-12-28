import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedTaskState } from '../../shared/types';
import { createWorkspace } from './createWorkspace';
import { startBlocker } from './selectors';
import { READY_CAPABILITIES, READY_ENGINES, createFakeDesktop, deferred } from './testing/fakeDesktop';
import { openWorkspace, settle } from './testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const SAVED: PersistedTaskState = {
  version: 1,
  tasks: [],
  selectedFeatureId: 'gif-image',
  selectedPresetByFeature: {},
  draftsByFeature: {},
  outputDirectory: 'D:\\Out',
};

describe('starting a workspace', () => {
  it('is usable and saves edits while engine detection is still running', async () => {
    const detection = deferred<typeof READY_ENGINES>();
    const saveTaskState = vi.fn(async () => ({ ok: true as const }));
    const { state, actions } = await openWorkspace({ detectEngines: () => detection.promise, saveTaskState });
    expect(state()).toMatchObject({ hydrated: true, engineCheck: 'pending', engines: [] });

    actions.selectFeature('audio-tools');
    actions.addPaths(['C:\\a.wav']);
    expect(startBlocker(state(), state().tasks)).toBe('正在加载工作区并检测处理核心…');
    await vi.advanceTimersByTimeAsync(350);
    expect(saveTaskState).toHaveBeenCalledWith(expect.objectContaining({ selectedFeatureId: 'audio-tools' }));

    detection.resolve(READY_ENGINES);
    await settle();
    expect(state()).toMatchObject({ engineCheck: 'done', engines: READY_ENGINES, capabilities: READY_CAPABILITIES });
    expect(startBlocker(state(), state().tasks)).toBeUndefined();
  });

  it('loads once and keeps a single event listener when started, stopped and started again', async () => {
    const loadTaskState = vi.fn(async () => SAVED);
    const detectEngines = vi.fn(async () => READY_ENGINES);
    const saveTaskState = vi.fn(async () => ({ ok: true as const }));
    const desktop = createFakeDesktop({ loadTaskState, detectEngines, saveTaskState });
    const workspace = createWorkspace(desktop);
    workspace.start()();
    const stop = workspace.start();
    await vi.advanceTimersByTimeAsync(350);

    expect(loadTaskState).toHaveBeenCalledTimes(1);
    expect(detectEngines).toHaveBeenCalledTimes(1);
    expect(saveTaskState).toHaveBeenCalledTimes(1);
    expect(desktop.listenerCount()).toBe(1);
    expect(workspace.getState()).toMatchObject({ hydrated: true, featureId: 'gif-image', outputDirectory: 'D:\\Out' });
    stop();
    expect(desktop.listenerCount()).toBe(0);
  });

  it('saves an edit whose save was cancelled by a stop once it starts again', async () => {
    const saveTaskState = vi.fn(async () => ({ ok: true as const }));
    const workspace = createWorkspace(createFakeDesktop({ saveTaskState }));
    const stop = workspace.start();
    await vi.advanceTimersByTimeAsync(350);
    workspace.actions.selectFeature('video-merge');
    stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveTaskState).toHaveBeenCalledTimes(1);

    workspace.start();
    await vi.advanceTimersByTimeAsync(350);
    expect(saveTaskState).toHaveBeenLastCalledWith(expect.objectContaining({ selectedFeatureId: 'video-merge' }));
  });

  it('keeps files that were added before the saved workspace arrived', async () => {
    const loading = deferred<PersistedTaskState>();
    const { state, actions } = await openWorkspace({ loadTaskState: () => loading.promise });
    actions.addPaths(['C:\\a.mkv']);
    const [added] = state().tasks;
    loading.resolve({ ...SAVED, tasks: [{ ...added, id: 'saved' }] });
    await settle();
    expect(state().tasks.map((task) => [task.id, task.outputPath])).toEqual([
      ['saved', 'C:\\a_converted.mp4'],
      [added.id, 'C:\\a_converted_2.mp4'],
    ]);
  });

  it('reports a failed load and still detects the engines', async () => {
    const { state } = await openWorkspace({ loadTaskState: async () => { throw new Error('读取失败'); } });
    expect(state()).toMatchObject({
      hydrated: true,
      engineCheck: 'done',
      engines: READY_ENGINES,
      toast: { kind: 'error', message: '工作区初始化失败：Error: 读取失败' },
    });
  });

  it('reports a failed first detection without giving up the workspace', async () => {
    const { state } = await openWorkspace({ loadTaskState: async () => SAVED, detectEngines: async () => { throw new Error('超时'); } });
    expect(state()).toMatchObject({
      featureId: 'gif-image',
      hydrated: true,
      engineCheck: 'done',
      engines: [],
      toast: { kind: 'error', message: '工作区初始化失败：Error: 超时' },
    });
  });
});

describe('refreshing the engines', () => {
  it('asks for a fresh detection and ignores a second request meanwhile', async () => {
    const detectEngines = vi.fn(async () => READY_ENGINES);
    const detectFfmpegCapabilities = vi.fn(async () => READY_CAPABILITIES);
    const { state, actions } = await openWorkspace({ detectEngines, detectFfmpegCapabilities });
    void actions.refreshEngines();
    void actions.refreshEngines();
    expect(state().engineCheck).toBe('checking');
    await settle();
    expect(detectEngines.mock.calls).toEqual([[false], [true]]);
    expect(detectFfmpegCapabilities.mock.calls).toEqual([[false], [true]]);
    expect(state()).toMatchObject({ engineCheck: 'done', toast: { kind: 'ok', message: '核心与硬件检测已更新。' } });
  });

  it('keeps the known engines when it fails', async () => {
    const { state, actions } = await openWorkspace({
      detectEngines: async (refresh) => {
        if (refresh) throw new Error('中断');
        return READY_ENGINES;
      },
    });
    await actions.refreshEngines();
    expect(state()).toMatchObject({ engineCheck: 'done', engines: READY_ENGINES, toast: { kind: 'error', message: '检测失败：Error: 中断' } });
  });
});

describe('toasts', () => {
  it('shows good news for 3.5 seconds and problems for 6.5', async () => {
    const { state, actions } = await openWorkspace();
    actions.notify('好');
    await vi.advanceTimersByTimeAsync(3499);
    expect(state().toast).toEqual({ message: '好', kind: 'ok' });
    await vi.advanceTimersByTimeAsync(1);
    expect(state().toast).toBeNull();

    actions.notify('坏', 'warning');
    await vi.advanceTimersByTimeAsync(6499);
    expect(state().toast?.message).toBe('坏');
    await vi.advanceTimersByTimeAsync(1);
    expect(state().toast).toBeNull();
  });

  it('gives a new toast its full time after the previous one was dismissed', async () => {
    const { state, actions } = await openWorkspace();
    actions.notify('一');
    await vi.advanceTimersByTimeAsync(3000);
    actions.dismissToast();
    expect(state().toast).toBeNull();
    actions.notify('二');
    await vi.advanceTimersByTimeAsync(3000);
    expect(state().toast?.message).toBe('二');
  });
});

describe('without a desktop', () => {
  async function openBrowser() {
    const workspace = createWorkspace();
    const stop = workspace.start();
    await settle();
    return { state: workspace.getState, actions: workspace.actions, stop };
  }

  it('starts empty and explains what needs the desktop app', async () => {
    const { state, actions, stop } = await openBrowser();
    expect(state()).toMatchObject({ desktop: false, hydrated: true, engineCheck: 'done' });
    await actions.addFiles();
    expect(state().toast).toEqual({ message: '请在桌面应用中添加本地文件。', kind: 'warning' });
    await actions.addFolder();
    expect(state().toast).toEqual({ message: '请在桌面应用中添加本地文件夹。', kind: 'warning' });
    actions.addPaths(['a.mkv']);
    await actions.start(false);
    expect(state().toast).toEqual({ message: '请在桌面应用中执行媒体处理。', kind: 'warning' });
    stop();
  });

  it('lets every action be tried without failing', async () => {
    const { state, actions } = await openBrowser();
    actions.selectFeature('mkv-workshop');
    actions.addPaths(['a.mkv']);
    const [{ id }] = state().tasks;
    expect(state().tasks[0]).toMatchObject({ inspectionStatus: 'error', inspectionError: '桌面桥接尚未就绪' });
    await Promise.all([
      actions.chooseOutputDirectory(),
      actions.changeOutputDirectory(),
      actions.addSources(id, ['b.srt']),
      actions.addAttachments(id),
      actions.replaceAttachment(id, 'x'),
      actions.inspectTask(id),
      actions.resetCompleted([id]),
      actions.refreshEngines(),
      actions.showOutput(id),
    ]);
    await actions.previewTask(id);
    expect(state().toast).toEqual({ message: '尚未检测到可用的 mpv 核心。', kind: 'warning' });
    await actions.cancelTask(id);
    expect(state().tasks[0].status).toBe('cancelled');
    await vi.advanceTimersByTimeAsync(1000);
    expect(state().saveStatus).toBe('正在加载工作区…');
  });
});
