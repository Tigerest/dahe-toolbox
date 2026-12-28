import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../../shared/ipc';
import { deferred } from '../testing/fakeDesktop';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openCompleted(overrides: Partial<DesktopApi> = {}, paths = ['C:\\one.mkv', 'C:\\two.mkv']) {
  const opened = await openWorkspace(overrides);
  opened.actions.addPaths(paths);
  const ids = opened.state().tasks.map((task) => task.id);
  await opened.actions.start(false);
  ids.forEach((taskId) => opened.desktop.emit({ taskId, type: 'complete' }));
  opened.actions.dismissToast();
  return { ...opened, ids };
}

describe('resetting completed tasks', () => {
  it('reopens them under new names and protects the earlier results', async () => {
    const { state, actions, ids } = await openCompleted();
    actions.selectFeature('gif-image');
    actions.setQuery('one');
    await actions.resetCompleted(ids);
    expect(state().tasks).toMatchObject([
      { status: 'queued', progress: 0, outputPath: 'C:\\one_converted_2.mp4', previousOutputs: ['C:\\one_converted.mp4'], parameters: { overwrite: false } },
      { status: 'queued', progress: 0, outputPath: 'C:\\two_converted_2.mp4', previousOutputs: ['C:\\two_converted.mp4'] },
    ]);
    expect([...state().selectedIds]).toEqual(ids);
    expect(state()).toMatchObject({
      featureId: 'video-transcode',
      query: '',
      resetting: false,
      panelRequest: { tab: 'video', reveal: true },
      toast: { kind: 'ok', message: '已重置 2 个任务，可继续编辑。再次导出使用新文件名，保留已有结果。' },
    });
  });

  it('skips names that exist on disk', async () => {
    const onDisk = new Set(['C:\\one_converted_2.mp4', 'C:\\one_converted_3.mp4']);
    const { state, actions, ids } = await openCompleted({ existingFiles: async (paths) => paths.filter((path) => onDisk.has(path)) });
    await actions.resetCompleted([ids[0]]);
    expect(state().tasks[0].outputPath).toBe('C:\\one_converted_4.mp4');
    expect(state().tasks[1].status).toBe('completed');
  });

  it('checks again when the queue took a name during the check', async () => {
    const checks = [deferred<string[]>(), deferred<string[]>()];
    const existingFiles = vi.fn((_paths: string[]) => checks[existingFiles.mock.calls.length - 1].promise);
    const { state, actions, ids } = await openCompleted({ existingFiles });
    const reset = actions.resetCompleted([ids[0]]);
    expect(state().resetting).toBe(true);
    actions.duplicateTask(ids[0]);
    expect(state().tasks[2].outputPath).toBe('C:\\one_converted_2.mp4');
    checks[0].resolve([]);
    await settle();
    expect(state().tasks[0].status).toBe('completed');
    checks[1].resolve([]);
    await reset;
    expect(existingFiles.mock.calls).toEqual([[['C:\\one_converted_2.mp4']], [['C:\\one_converted_3.mp4']]]);
    expect(state().tasks[0]).toMatchObject({ status: 'queued', outputPath: 'C:\\one_converted_3.mp4' });
  });

  it('leaves out a task that was removed during the check, even after an undo', async () => {
    const check = deferred<string[]>();
    const { state, actions, ids } = await openCompleted({ existingFiles: () => check.promise });
    const reset = actions.resetCompleted(ids);
    actions.removeTasks([ids[0]]);
    actions.undoRemoval();
    check.resolve([]);
    await reset;
    expect(Object.fromEntries(state().tasks.map((task) => [task.id, task.status]))).toEqual({ [ids[0]]: 'completed', [ids[1]]: 'queued' });
    expect([...state().selectedIds]).toEqual([ids[1]]);
  });

  it('runs one reset at a time and only for completed tasks', async () => {
    const check = deferred<string[]>();
    const existingFiles = vi.fn(() => check.promise);
    const { state, actions, ids } = await openCompleted({ existingFiles });
    actions.duplicateTask(ids[0]);
    await actions.resetCompleted();
    expect(existingFiles).not.toHaveBeenCalled();
    const reset = actions.resetCompleted([ids[0]]);
    await actions.resetCompleted([ids[1]]);
    check.resolve([]);
    await reset;
    expect(existingFiles).toHaveBeenCalledTimes(1);
    expect(state().tasks.map((task) => task.status)).toEqual(['queued', 'completed', 'queued']);
  });

  it('checks long queues in batches of 200', async () => {
    const existingFiles = vi.fn(async (_paths: string[]) => []);
    const { actions, ids } = await openCompleted({ existingFiles }, Array.from({ length: 201 }, (_, index) => `C:\\${index}.mkv`));
    await actions.resetCompleted(ids);
    expect(existingFiles.mock.calls.map(([paths]) => paths.length)).toEqual([200, 1]);
  });

  it('reports a failed check', async () => {
    const { state, actions, ids } = await openCompleted({ existingFiles: async () => { throw new Error('网络盘断开'); } });
    await actions.resetCompleted([ids[0]]);
    expect(state()).toMatchObject({ resetting: false, toast: { kind: 'error', message: '重置失败：网络盘断开' } });
    expect(state().tasks[0].status).toBe('completed');
  });

  // A thousand names are tried, which takes seconds on a busy computer.
  it('gives up when every name is taken', { timeout: 30_000 }, async () => {
    const { state, actions, ids } = await openCompleted({ existingFiles: async (paths) => paths });
    await actions.resetCompleted([ids[0]]);
    expect(state()).toMatchObject({ resetting: false, toast: { kind: 'error', message: '重置失败：同名结果过多，请先更改输出目录。' } });
    expect(state().tasks[0].status).toBe('completed');
  });

  it('reopens an extraction whose tracks could not be read again', async () => {
    const { state, actions } = await openWorkspace({ inspectMedia: async () => ({ ok: false, error: '文件不存在' }) });
    actions.selectFeature('track-extract');
    actions.addPaths(['C:\\a.mkv']);
    await settle();
    const [task] = state().tasks;
    const reopened = await openWorkspace({
      inspectMedia: async () => ({ ok: false, error: '文件不存在' }),
      loadTaskState: async () => ({ version: 1, tasks: [{ ...task, status: 'completed' }], selectedFeatureId: null, selectedPresetByFeature: {}, draftsByFeature: {}, outputDirectory: '' }),
    });
    await reopened.actions.resetCompleted([task.id]);
    expect(reopened.state().tasks[0].status).toBe('queued');
  });
});
