import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi, StartResult } from '../../../shared/ipc';
import { READY_CAPABILITIES, deferred } from '../testing/fakeDesktop';
import { openWorkspace } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openQueue(overrides: Partial<DesktopApi> = {}) {
  const startTasks = vi.fn<DesktopApi['startTasks']>(async () => ({ accepted: true }));
  const opened = await openWorkspace({ startTasks, ...overrides });
  opened.actions.addPaths(['C:\\one.mkv', 'C:\\two.mkv']);
  opened.actions.dismissToast();
  const [one, two] = opened.state().tasks.map((task) => task.id);
  return { ...opened, startTasks, one, two, task: (id: string) => opened.state().tasks.find((task) => task.id === id) };
}

describe('starting the queue', () => {
  it('submits every waiting task and locks it', async () => {
    const { state, actions, startTasks, one, two } = await openQueue();
    await actions.start(false);
    expect(startTasks.mock.calls).toEqual([[state().tasks]]);
    expect([...state().submittedIds]).toEqual([one, two]);
    expect(state().toast).toBeNull();

    await actions.start(false);
    expect(startTasks).toHaveBeenCalledTimes(1);
    expect(state().toast).toEqual({ message: '队列正在运行，请等待本轮结束。', kind: 'warning' });
  });

  it('submits only the selection when asked to', async () => {
    const { state, actions, startTasks, two } = await openQueue();
    actions.toggleTask(two, false);
    await actions.start(true);
    expect(startTasks.mock.calls[0][0].map((task) => task.id)).toEqual([two]);
    expect([...state().submittedIds]).toEqual([two]);
  });

  it('explains why nothing can start', async () => {
    const { state, actions, startTasks, one } = await openQueue();
    actions.toggleTask(one, false);
    actions.changeParameters({ trimStart: 'x' });
    await actions.start(false);
    expect(state().toast).toEqual({ message: 'one.mkv：剪辑时间格式无效，请使用 00:01:30.500。', kind: 'warning' });
    expect(startTasks).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<StartResult>, string]>([
    ['refuses', async () => ({ accepted: false, error: '队列正忙' }), '队列正忙'],
    ['fails', async () => { throw new Error('断开'); }, '启动失败：Error: 断开'],
  ])('unlocks the tasks when the main process %s', async (_name, startTasks, message) => {
    const { state, actions, task, one } = await openQueue({ startTasks });
    await actions.start(false);
    expect(state().submittedIds.size).toBe(0);
    expect(state().toast).toEqual({ message, kind: 'error' });
    expect(task(one)?.status).toBe('queued');
  });

  it('replaces an unavailable hardware encoder and says so once', async () => {
    const { state, actions, startTasks } = await openQueue();
    actions.toggleVisibleTasks();
    actions.changeParameters({ videoCodec: 'h264_nvenc', encoderPreset: 'p5' });
    await actions.start(false);
    expect(startTasks.mock.calls[0][0]).toMatchObject(Array(2).fill({ parameters: { videoCodec: 'libx264', encoderPreset: 'medium' } }));
    expect(state().tasks[0].parameters.videoCodec).toBe('libx264');
    expect(state().toast).toEqual({ message: '硬件编码不可用，已降级：h264_nvenc → libx264', kind: 'warning' });
  });

  it('does not start without a software encoder to fall back to', async () => {
    const { state, actions, startTasks, one } = await openQueue({
      detectFfmpegCapabilities: async () => ({ ...READY_CAPABILITIES, encoders: ['h264_nvenc'] }),
    });
    actions.toggleTask(one, false);
    actions.changeParameters({ videoCodec: 'h264_nvenc' });
    await actions.start(false);
    expect(startTasks).not.toHaveBeenCalled();
    expect(state()).toMatchObject({ toast: { kind: 'error', message: 'h264_nvenc 当前不可用，且 FFmpeg 核心中没有可用的软件降级编码器' } });
    expect(state().submittedIds.size).toBe(0);
  });
});

describe('locked tasks', () => {
  it('refuse every edit until they end', async () => {
    const { state, actions, one, two } = await openQueue({ selectOutputDirectory: async () => 'D:\\Out' });
    actions.toggleVisibleTasks();
    await actions.start(false);
    const { tasks } = state();
    actions.changeParameters({ quality: 1 });
    actions.resetParameters();
    actions.changePreset('stream-copy');
    actions.removeTasks([one, two]);
    actions.retryTasks([one]);
    actions.changeTrack(one, '0:0', { selected: false });
    actions.changeChapters(one, []);
    await actions.changeOutputDirectory();
    await actions.addSources(one);
    await actions.addAttachments(one);
    await actions.resetCompleted([one]);
    await actions.inspectTask(one);
    expect(state().tasks).toBe(tasks);
    expect(state().toast).toBeNull();
    await actions.addSources(one, ['C:\\x.srt']);
    expect(state().toast).toEqual({ message: '当前任务不能编辑，请等待执行结束。', kind: 'warning' });
  });
});

describe('cancelling a task', () => {
  it('waits for the engine when the task was submitted', async () => {
    const { state, actions, desktop, task, one } = await openQueue();
    await actions.start(false);
    desktop.emit({ taskId: one, type: 'status', status: 'running' });
    await actions.cancelTask(one);
    expect(state().toast).toEqual({ message: '正在取消任务，请等待核心停止。', kind: 'ok' });
    expect(task(one)?.status).toBe('running');
    desktop.emit({ taskId: one, type: 'status', status: 'cancelled' });
    expect(task(one)?.status).toBe('cancelled');
  });

  it('cancels a task that only waits in the list by itself', async () => {
    const { state, actions, task, one, two } = await openQueue({ cancelTask: async () => false });
    await actions.cancelTask(one);
    expect(task(one)?.status).toBe('cancelled');
    expect(task(two)?.status).toBe('queued');
    expect(state().toast).toBeNull();
  });

  it('leaves a task alone that finished before the answer arrived', async () => {
    const answer = deferred<boolean>();
    const { state, actions, desktop, task, one } = await openQueue({ cancelTask: () => answer.promise });
    await actions.start(false);
    const cancelling = actions.cancelTask(one);
    desktop.emit({ taskId: one, type: 'complete' });
    answer.resolve(false);
    await cancelling;
    expect(task(one)?.status).toBe('completed');
    expect(state().toast).toEqual({ message: '当前任务已经结束，无法取消。', kind: 'warning' });
  });

  it('says nothing more when the cancellation already arrived', async () => {
    const answer = deferred<boolean>();
    const { state, actions, desktop, one } = await openQueue({ cancelTask: () => answer.promise });
    await actions.start(false);
    const cancelling = actions.cancelTask(one);
    desktop.emit({ taskId: one, type: 'status', status: 'cancelled' });
    answer.resolve(true);
    await cancelling;
    expect(state().toast).toBeNull();
  });

  it('ignores finished and unknown tasks', async () => {
    const cancelTask = vi.fn(async () => true);
    const { actions, desktop, one } = await openQueue({ cancelTask });
    desktop.emit({ taskId: one, type: 'complete' });
    await actions.cancelTask(one);
    await actions.cancelTask('unknown');
    expect(cancelTask).not.toHaveBeenCalled();
  });
});

describe('opening files outside the app', () => {
  it('previews the first input and selects the task', async () => {
    const previewMedia = vi.fn<DesktopApi['previewMedia']>(async () => ({ ok: true }));
    const { state, actions, two } = await openQueue({ previewMedia });
    await actions.previewTask(two);
    expect(previewMedia).toHaveBeenCalledWith('C:\\two.mkv');
    expect([...state().selectedIds]).toEqual([two]);
    expect(state().toast).toEqual({ message: '已使用 mpv 打开输入文件。', kind: 'ok' });
    previewMedia.mockResolvedValue({ ok: false, error: '未检测到可用的 mpv 核心' });
    await actions.previewTask(two);
    expect(state().toast).toEqual({ message: '未检测到可用的 mpv 核心', kind: 'warning' });
  });

  it('shows the output folder', async () => {
    const showItem = vi.fn(async () => true);
    const { actions, one } = await openQueue({ showItem });
    await actions.showOutput(one);
    expect(showItem).toHaveBeenCalledWith('C:\\');
  });

  it('turns failed requests into messages', async () => {
    const fail = async () => { throw new Error('断开'); };
    const { state, actions, one } = await openQueue({ previewMedia: fail, showItem: fail, cancelTask: fail });
    await actions.previewTask(one);
    expect(state().toast).toEqual({ message: '预览失败：Error: 断开', kind: 'error' });
    await actions.showOutput(one);
    expect(state().toast).toEqual({ message: '打开输出位置失败：Error: 断开', kind: 'error' });
    await actions.cancelTask(one);
    expect(state().toast).toEqual({ message: '取消任务失败：Error: 断开', kind: 'error' });
  });
});
