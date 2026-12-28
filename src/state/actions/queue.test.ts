import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openQueue(paths = ['C:\\one.mkv', 'C:\\two.mkv', 'C:\\three.mkv']) {
  const opened = await openWorkspace();
  opened.actions.addPaths(paths);
  opened.actions.dismissToast();
  const ids = opened.state().tasks.map((task) => task.id);
  return {
    ...opened,
    ids,
    selected: () => [...opened.state().selectedIds],
    statuses: () => opened.state().tasks.map((task) => task.status),
    /** Runs the whole queue: one status per task, in order. */
    finish: async (...endings: Array<'complete' | 'failed' | 'cancelled'>) => {
      await opened.actions.start(false);
      endings.forEach((ending, index) => {
        const taskId = ids[index];
        if (ending === 'complete') opened.desktop.emit({ taskId, type: 'complete' });
        else if (ending === 'failed') opened.desktop.emit({ taskId, type: 'failed', error: '编码器错误' });
        else opened.desktop.emit({ taskId, type: 'status', status: 'cancelled' });
      });
      opened.actions.dismissToast();
    },
  };
}

describe('selecting tasks', () => {
  it('selects a single task together with its feature and settings', async () => {
    const { state, actions, ids, selected } = await openQueue();
    actions.selectFeature('gif-image');
    actions.toggleTask(ids[1], false);
    expect(selected()).toEqual([ids[1]]);
    expect(state()).toMatchObject({ featureId: 'video-transcode', panelRequest: { tab: 'video', reveal: true } });
  });

  it('adds to and removes from the selection without leaving the feature', async () => {
    const { state, actions, ids, selected } = await openQueue();
    actions.selectFeature('gif-image');
    actions.toggleTask(ids[0], true);
    actions.toggleTask(ids[1], true);
    expect(selected()).toEqual([ids[0], ids[1]]);
    actions.toggleTask(ids[0], true);
    expect(selected()).toEqual([ids[1]]);
    expect(state().featureId).toBe('gif-image');
  });

  it('toggles only the visible tasks', async () => {
    const { actions, ids, selected } = await openQueue();
    actions.setQuery('one');
    actions.toggleVisibleTasks();
    expect(selected()).toEqual([ids[0]]);
    actions.toggleVisibleTasks();
    expect(selected()).toEqual([]);
  });
});

describe('removing tasks', () => {
  it('removes records and brings them back', async () => {
    const { state, actions, ids } = await openQueue();
    actions.toggleVisibleTasks();
    actions.removeTasks([ids[0], ids[1]]);
    expect(state().tasks.map((task) => task.id)).toEqual([ids[2]]);
    expect([...state().selectedIds]).toEqual([ids[2]]);
    expect(state().toast).toEqual({ message: '已移除 2 条任务记录，输入和输出文件均保留。', kind: 'ok' });

    actions.setFilter('failed');
    actions.undoRemoval();
    expect(state().tasks.map((task) => task.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect(state()).toMatchObject({ removedTasks: [], filter: 'all', query: '', toast: { message: '已恢复移除的任务记录。' } });

    actions.dismissToast();
    actions.undoRemoval();
    expect(state()).toMatchObject({ toast: null });
    expect(state().tasks).toHaveLength(3);
  });

  it('removes the selection or everything completed', async () => {
    const { state, actions, ids, finish } = await openQueue();
    await finish('complete', 'failed', 'complete');
    actions.clearCompleted();
    expect(state().tasks.map((task) => task.id)).toEqual([ids[1]]);
    actions.toggleTask(ids[1], false);
    actions.removeSelected();
    expect(state().tasks).toEqual([]);
  });

  it('keeps submitted and running tasks', async () => {
    const { state, actions, desktop, ids } = await openQueue();
    await actions.start(false);
    desktop.emit({ taskId: ids[0], type: 'status', status: 'running' });
    const before = state();
    actions.removeTasks(ids);
    expect(state()).toBe(before);
  });
});

describe('queueing tasks again', () => {
  it('copies a finished task as a new one with its own output', async () => {
    const { state, actions, ids, finish } = await openQueue(['C:\\one.mkv']);
    await finish('complete');
    actions.duplicateTask(ids[0]);
    const copy = state().tasks[1];
    expect(copy).toMatchObject({ status: 'queued', progress: 0, outputPath: 'C:\\one_converted_2.mp4' });
    expect(copy.id).not.toBe(ids[0]);
    expect([...state().selectedIds]).toEqual([copy.id]);
    expect(state().toast).toEqual({ message: '已复制任务。', kind: 'ok' });
  });

  it('retries only what failed or was cancelled', async () => {
    const { state, actions, ids, finish, selected, statuses } = await openQueue();
    await finish('failed', 'cancelled', 'complete');
    actions.setQuery('one');
    actions.retryTasks(ids);
    expect(statuses()).toEqual(['queued', 'queued', 'completed']);
    expect(state().tasks[0]).toMatchObject({ progress: 0, error: undefined });
    expect(selected()).toEqual([ids[0], ids[1]]);
    expect(state()).toMatchObject({ query: '', toast: { kind: 'ok', message: '已将 2 个任务重新排队，点击开始执行。' } });
  });

  it('retries the selection by default and ignores one without failures', async () => {
    const { state, actions, ids, finish, statuses } = await openQueue();
    await finish('failed', 'failed', 'complete');
    actions.toggleTask(ids[1], false);
    actions.retryTasks();
    expect(statuses()).toEqual(['failed', 'queued', 'completed']);
    actions.dismissToast();
    actions.toggleTask(ids[2], false);
    actions.retryTasks();
    expect(state().toast).toBeNull();
  });

  it('reads MKV resources again when they are missing', async () => {
    const inspectMedia = vi.fn(async () => ({ ok: false as const, error: '损坏' }));
    const { state, actions } = await openWorkspace({ inspectMedia });
    actions.selectFeature('mkv-workshop');
    actions.addPaths(['C:\\a.mkv']);
    await settle();
    const [{ id }] = state().tasks;
    actions.duplicateTask(id);
    actions.removeTasks([id]);
    actions.undoRemoval();
    await actions.cancelTask(id);
    actions.retryTasks([id]);
    expect(inspectMedia).toHaveBeenCalledTimes(4);
  });
});
