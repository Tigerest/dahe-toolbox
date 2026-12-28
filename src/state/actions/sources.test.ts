import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../../shared/ipc';
import type { FeatureId } from '../../../shared/types';
import { startBlocker } from '../selectors';
import { deferred, mediaInfo } from '../testing/fakeDesktop';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Inspection = Awaited<ReturnType<DesktopApi['inspectMedia']>>;

async function openTask(featureId: FeatureId, paths: string[], overrides: Partial<DesktopApi> = {}) {
  const opened = await openWorkspace(overrides);
  opened.actions.selectFeature(featureId);
  opened.actions.addPaths(paths);
  await settle();
  opened.actions.dismissToast();
  const [{ id }] = opened.state().tasks;
  return { ...opened, id, task: () => opened.state().tasks[0], sources: () => opened.state().tasks[0].sources };
}

describe('adding tracks to an MKV task', () => {
  /** The first file answers at once, later ones when the test decides. */
  async function openImporting(overrides: Partial<DesktopApi> = {}) {
    const answer = deferred<Inspection>();
    const opened = await openTask('mkv-workshop', ['C:\\a.mkv'], {
      inspectMedia: async (path) => (path === 'C:\\a.mkv' ? { ok: true, info: mediaInfo(path) } : answer.promise),
      ...overrides,
    });
    return { ...opened, answer };
  }

  it('reads the files first and appends them to the edits made meanwhile', async () => {
    const { state, actions, answer, id, task, sources } = await openImporting();
    const adding = actions.addSources(id, ['C:\\b.srt']);
    expect([...state().importingIds]).toEqual([id]);
    expect(startBlocker(state(), state().tasks)).toBe('正在添加轨道或片段，读取完成后即可开始。');
    actions.changeTrack(id, '0:1', { name: '主音轨' });
    answer.resolve({ ok: true, info: mediaInfo('C:\\b.srt') });
    await adding;
    expect(sources()).toEqual(['C:\\a.mkv', 'C:\\b.srt']);
    expect(task().trackOptions?.map((track) => [track.key, track.name])).toEqual([['0:0', ''], ['0:1', '主音轨'], ['0:2', ''], ['1:0', ''], ['1:1', ''], ['1:2', '']]);
    expect(state().importingIds.size).toBe(0);
    expect(state().toast).toEqual({ message: '已向当前任务添加 3 条轨道。', kind: 'ok' });
  });

  it('runs one import per task', async () => {
    const { actions, answer, id, sources } = await openImporting();
    const adding = actions.addSources(id, ['C:\\b.srt']);
    await actions.addSources(id, ['C:\\c.srt']);
    answer.resolve({ ok: true, info: mediaInfo('C:\\b.srt') });
    await adding;
    expect(sources()).toEqual(['C:\\a.mkv', 'C:\\b.srt']);
  });

  it('adds nothing when one file cannot be read', async () => {
    const { state, actions, answer, id, sources } = await openImporting();
    const adding = actions.addSources(id, ['C:\\sub\\b.srt', 'C:\\c.srt']);
    answer.resolve({ ok: false, error: '无法识别' });
    await adding;
    expect(sources()).toEqual(['C:\\a.mkv']);
    expect(state().importingIds.size).toBe(0);
    expect(state().toast).toEqual({ message: '添加失败：b.srt：无法识别', kind: 'error' });
  });

  it('abandons the import of a removed task, even after an undo', async () => {
    const { state, actions, answer, id, sources } = await openImporting();
    const adding = actions.addSources(id, ['C:\\b.srt']);
    actions.removeTasks([id]);
    expect(state().importingIds.size).toBe(0);
    actions.undoRemoval();
    actions.dismissToast();
    answer.resolve({ ok: true, info: mediaInfo('C:\\b.srt') });
    await adding;
    expect(sources()).toEqual(['C:\\a.mkv']);
    expect(state().toast).toBeNull();
  });

  it('says nothing about the failed import of a removed task', async () => {
    const { state, actions, answer, id } = await openImporting();
    const adding = actions.addSources(id, ['C:\\b.srt']);
    actions.removeTasks([id]);
    actions.dismissToast();
    answer.resolve({ ok: false, error: '无法识别' });
    await adding;
    expect(state().toast).toBeNull();
  });

  it('reports a task that is being read again instead of crashing', async () => {
    const { state, actions, desktop, id, sources } = await openTask('mkv-workshop', ['C:\\a.mkv']);
    const answer = deferred<Inspection>();
    desktop.inspectMedia = (path) => (path === 'C:\\b.srt' ? answer.promise : new Promise(() => undefined));
    const adding = actions.addSources(id, ['C:\\b.srt']);
    void actions.inspectTask(id);
    answer.resolve({ ok: true, info: mediaInfo('C:\\b.srt') });
    await adding;
    expect(sources()).toEqual(['C:\\a.mkv']);
    expect(state()).toMatchObject({ toast: { kind: 'error', message: '添加失败：请先选择一个已读取完成的 MKV 封装任务。' } });
  });

  it('warns about files that are already part of the task', async () => {
    const { state, actions, id } = await openImporting();
    await actions.addSources(id, ['c:/A.MKV']);
    expect(state().toast).toEqual({ message: '所选文件已在当前任务中，可在列表恢复已移除的轨道。', kind: 'warning' });
  });

  it('does nothing after a cancelled dialog and reports a failed one', async () => {
    let choose = async (): Promise<string[]> => [];
    const { state, actions, id } = await openImporting({ selectFiles: () => choose() });
    await actions.addSources(id);
    expect(state().toast).toBeNull();
    choose = async () => { throw new Error('断开'); };
    await actions.addSources(id);
    expect(state()).toMatchObject({ toast: { kind: 'error', message: '添加失败：断开' } });
    expect(state().importingIds.size).toBe(0);
  });

  it('asks to reset a completed task first', async () => {
    const { state, actions, desktop, id } = await openImporting();
    desktop.emit({ taskId: id, type: 'complete' });
    actions.dismissToast();
    await actions.addSources(id);
    expect(state().toast).toBeNull();
    await actions.addSources(id, ['C:\\b.srt']);
    expect(state().toast).toEqual({ message: '先点击“重置并编辑”，即可继续添加轨道。', kind: 'warning' });
  });
});

describe('the clips of a merge', () => {
  const CLIPS = ['C:\\1.mp4', 'C:\\2.mp4', 'C:\\3.mp4'];

  it('keeps reordering and removals made while more clips are chosen', async () => {
    const dialog = deferred<string[]>();
    const { state, actions, id, sources } = await openTask('video-merge', CLIPS, { selectFiles: () => dialog.promise });
    const adding = actions.addSources(id);
    actions.moveSource(id, 2, -1);
    actions.removeSource(id, 0);
    expect(sources()).toEqual(['C:\\3.mp4', 'C:\\2.mp4']);
    dialog.resolve(['C:\\2.mp4', 'C:\\1.mp4', 'C:\\4.mp4']);
    await adding;
    expect(sources()).toEqual(['C:\\3.mp4', 'C:\\2.mp4', 'C:\\1.mp4', 'C:\\4.mp4']);
    expect(state().toast).toEqual({ message: '已向合并清单添加 2 个片段。', kind: 'ok' });
  });

  it('stays unchanged when moved past an end or reduced to nothing', async () => {
    const { state, actions, id } = await openTask('video-merge', CLIPS);
    const { tasks } = state();
    actions.moveSource(id, 0, -1);
    actions.moveSource(id, 2, 1);
    expect(state().tasks).toBe(tasks);
    actions.removeSource(id, 0);
    actions.removeSource(id, 0);
    actions.removeSource(id, 0);
    expect(state().tasks[0].sources).toEqual(['C:\\3.mp4']);
  });

  it('refuses more than 200 files', async () => {
    const { state, actions, id, sources } = await openTask('video-merge', CLIPS);
    await actions.addSources(id, Array.from({ length: 198 }, (_, index) => `D:\\${index}.mp4`));
    expect(sources()).toEqual(CLIPS);
    expect(state().toast).toEqual({ message: '添加失败：单个任务最多添加 200 个输入文件。', kind: 'error' });
  });

  it('does not exist for tasks with a single input', async () => {
    const { state, actions, id } = await openTask('video-transcode', ['C:\\a.mkv']);
    const before = state();
    await actions.addSources(id, ['C:\\b.mkv']);
    actions.moveSource(id, 0, 1);
    actions.removeSource(id, 0);
    expect(state()).toBe(before);
  });
});
