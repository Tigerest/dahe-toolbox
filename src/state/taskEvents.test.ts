import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openWorkspace } from './testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openRunning() {
  const opened = await openWorkspace();
  opened.actions.addPaths(['C:\\one.mkv', 'C:\\two.mkv']);
  await opened.actions.start(false);
  opened.actions.dismissToast();
  const [one, two] = opened.state().tasks.map((task) => task.id);
  return { ...opened, one, two, task: (id: string) => opened.state().tasks.find((task) => task.id === id) };
}

describe('task events', () => {
  it('follows a task from start to completion and then unlocks it', async () => {
    const { desktop, state, task, one, two } = await openRunning();
    desktop.emit({ taskId: one, type: 'status', status: 'running' });
    expect(task(one)).toMatchObject({ status: 'running', error: undefined, etaSeconds: undefined });
    expect([...state().submittedIds]).toEqual([one, two]);

    desktop.emit({ taskId: one, type: 'progress', progress: 40, speed: '2x', etaSeconds: 9 });
    expect(task(one)).toMatchObject({ progress: 40, speed: '2x', etaSeconds: 9 });
    desktop.emit({ taskId: one, type: 'progress', progress: 50 });
    expect(task(one)).toMatchObject({ progress: 50, speed: '2x', etaSeconds: undefined });

    desktop.emit({ taskId: one, type: 'complete' });
    expect(task(one)).toMatchObject({ status: 'completed', progress: 100, etaSeconds: 0, error: undefined });
    expect([...state().submittedIds]).toEqual([two]);
    expect(state().toast).toEqual({ message: '任务处理完成。', kind: 'ok' });
    expect(task(two)?.status).toBe('queued');
  });

  it('keeps the reason of a failure and unlocks the task', async () => {
    const { desktop, state, task, one, two } = await openRunning();
    desktop.emit({ taskId: one, type: 'progress', progress: 30, etaSeconds: 8 });
    desktop.emit({ taskId: one, type: 'failed', error: '编码器错误' });
    expect(task(one)).toMatchObject({ status: 'failed', progress: 30, error: '编码器错误', etaSeconds: undefined });
    expect([...state().submittedIds]).toEqual([two]);
    expect(state().toast).toEqual({ message: '编码器错误', kind: 'error' });
  });

  it('unlocks a cancelled task without a message', async () => {
    const { desktop, state, task, one, two } = await openRunning();
    desktop.emit({ taskId: one, type: 'status', status: 'cancelled' });
    expect(task(one)?.status).toBe('cancelled');
    expect([...state().submittedIds]).toEqual([two]);
    expect(state().toast).toBeNull();
  });

  it('changes nothing for an unknown or removed task', async () => {
    const { desktop, state, actions, one } = await openRunning();
    desktop.emit({ taskId: one, type: 'complete' });
    actions.removeTasks([one]);
    actions.dismissToast();
    const before = state();
    desktop.emit({ taskId: one, type: 'progress', progress: 10 });
    desktop.emit({ taskId: one, type: 'failed', error: '迟到' });
    desktop.emit({ taskId: 'unknown', type: 'complete' });
    expect(state()).toBe(before);
  });
});
