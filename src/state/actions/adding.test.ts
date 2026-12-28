import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../../shared/ipc';
import { deferred, mediaInfo } from '../testing/fakeDesktop';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Inspection = Awaited<ReturnType<DesktopApi['inspectMedia']>>;

describe('adding files', () => {
  it('creates one task per file, selects the first and shows its settings', async () => {
    const { state, actions } = await openWorkspace();
    actions.setQuery('zzz');
    actions.addPaths(['C:\\a.mkv', 'C:\\b.mkv']);
    const [first] = state().tasks;
    expect(state().tasks.map((task) => task.outputPath)).toEqual(['C:\\a_converted.mp4', 'C:\\b_converted.mp4']);
    expect([...state().selectedIds]).toEqual([first.id]);
    expect(state()).toMatchObject({
      filter: 'all',
      query: '',
      panelRequest: { tab: 'video', reveal: true },
      toast: { kind: 'ok', message: '已使用“通用 H.264”创建 2 个任务。' },
    });
  });

  it('gives a file that is added again another output name', async () => {
    const { state, actions } = await openWorkspace();
    actions.addPaths(['C:\\a.mkv']);
    actions.addPaths(['C:\\a.mkv']);
    expect(state().tasks.map((task) => task.outputPath)).toEqual(['C:\\a_converted.mp4', 'C:\\a_converted_2.mp4']);
  });

  it('uses the draft and the default output folder', async () => {
    const { state, actions } = await openWorkspace({ selectOutputDirectory: async () => 'D:\\Out' });
    actions.changeParameters({ quality: 18 });
    await actions.chooseOutputDirectory();
    actions.addPaths(['C:\\a.mkv']);
    expect(state().tasks[0]).toMatchObject({ outputDirectory: 'D:\\Out', outputPath: 'D:\\Out\\a_converted.mp4', parameters: { quality: 18 } });
  });

  it('warns when nothing usable was given and stays silent for a cancelled dialog', async () => {
    const { state, actions } = await openWorkspace();
    actions.addPaths([' ']);
    expect(state().toast).toEqual({ message: '没有识别到可以加入的文件。', kind: 'warning' });
    actions.dismissToast();
    await actions.addFiles();
    await actions.addFolder();
    expect(state()).toMatchObject({ tasks: [], toast: null });
  });

  it('refuses more files than one task may hold instead of creating a task that cannot run', async () => {
    const { state, actions } = await openWorkspace();
    const clips = (count: number) => Array.from({ length: count }, (_, index) => `C:\\clip-${index}.mp4`);
    actions.selectFeature('video-merge');
    actions.addPaths(clips(201));
    expect(state()).toMatchObject({ tasks: [], toast: { kind: 'warning', message: '单个任务最多添加 200 个输入文件，请分批添加。' } });
    actions.addPaths(clips(200));
    expect(state().tasks.map((task) => task.sources.length)).toEqual([200]);
    actions.selectFeature('video-transcode');
    actions.addPaths(clips(201));
    expect(state().tasks).toHaveLength(202);
  });

  it('adds chosen files with the feature shown when the dialog closes', async () => {
    const dialog = deferred<string[]>();
    const { state, actions } = await openWorkspace({ selectFiles: () => dialog.promise });
    const adding = actions.addFiles();
    actions.selectFeature('audio-tools');
    dialog.resolve(['C:\\a.mkv']);
    await adding;
    expect(state().tasks[0]).toMatchObject({ featureId: 'audio-tools', outputPath: 'C:\\a.flac' });
  });

  it('reports dialogs that fail', async () => {
    const fail = async () => { throw new Error('无响应'); };
    const { state, actions } = await openWorkspace({ selectFiles: fail, selectFolderFiles: fail });
    await actions.addFiles();
    expect(state().toast).toEqual({ message: '添加文件失败：Error: 无响应', kind: 'error' });
    await actions.addFolder();
    expect(state().toast).toEqual({ message: '读取文件夹失败：Error: 无响应', kind: 'error' });
  });
});

describe('reading MKV resources', () => {
  async function openMkv(overrides: Partial<DesktopApi> = {}) {
    const opened = await openWorkspace(overrides);
    opened.actions.selectFeature('mkv-workshop');
    opened.actions.addPaths(['C:\\a.mkv']);
    const [{ id }] = opened.state().tasks;
    return { ...opened, id, task: () => opened.state().tasks[0] };
  }

  it('fills in tracks, attachments and chapters', async () => {
    const { task } = await openMkv();
    expect(task().inspectionStatus).toBe('loading');
    await settle();
    expect(task()).toMatchObject({
      inspectionStatus: 'ready',
      sourceInfo: [mediaInfo('C:\\a.mkv')],
      trackOptions: [{ key: '0:0', selected: true }, { key: '0:1', selected: true }, { key: '0:2', selected: true }],
      attachmentOptions: [{ key: '0:1', fileName: 'font.ttf' }],
      chapterEditions: [{ key: '0:edition:0' }],
    });
  });

  it('names extracted files after the tracks and avoids files of other tasks', async () => {
    const { state, actions } = await openWorkspace();
    actions.selectFeature('track-extract');
    actions.addPaths(['C:\\a.mkv']);
    actions.addPaths(['C:\\a.mkv']);
    await settle();
    expect(state().tasks.map((task) => task.outputPath)).toEqual(['C:\\a_track-1_und.aac', 'C:\\a_track-1_und_2.aac']);
  });

  it('keeps the reason when a file cannot be read, and can be tried again', async () => {
    let readable = false;
    const { actions, task, id } = await openMkv({
      inspectMedia: async (path) => (readable ? { ok: true, info: mediaInfo(path) } : { ok: false, error: '不是媒体文件' }),
    });
    await settle();
    expect(task()).toMatchObject({ inspectionStatus: 'error', inspectionError: '不是媒体文件' });
    readable = true;
    await actions.inspectTask(id);
    expect(task()).toMatchObject({ inspectionStatus: 'ready', inspectionError: undefined });
  });

  it('keeps the message of a request that failed', async () => {
    const { task } = await openMkv({ inspectMedia: async () => { throw new Error('连接断开'); } });
    await settle();
    expect(task()).toMatchObject({ inspectionStatus: 'error', inspectionError: '连接断开' });
  });

  it('ignores the answer to an older request', async () => {
    const answers = [deferred<Inspection>(), deferred<Inspection>()];
    let request = 0;
    const { actions, task, id } = await openMkv({ inspectMedia: () => answers[request++].promise });
    const second = actions.inspectTask(id);
    answers[1].resolve({ ok: true, info: { ...mediaInfo('C:\\a.mkv'), title: '新' } });
    await second;
    answers[0].resolve({ ok: false, error: '旧' });
    await settle();
    expect(task()).toMatchObject({ inspectionStatus: 'ready', sourceInfo: [{ title: '新' }] });
  });

  it('ignores an answer from before a removal that was undone', async () => {
    const answers = [deferred<Inspection>(), deferred<Inspection>()];
    let request = 0;
    const { actions, state, task, id } = await openMkv({ inspectMedia: () => answers[request++].promise });
    actions.removeTasks([id]);
    actions.undoRemoval();
    answers[0].resolve({ ok: false, error: '旧' });
    await settle();
    expect(task().inspectionStatus).toBe('loading');
    answers[1].resolve({ ok: true, info: mediaInfo('C:\\a.mkv') });
    await settle();
    expect(task().inspectionStatus).toBe('ready');
    expect(state().tasks).toHaveLength(1);
  });

  it('leaves a task alone that started running meanwhile', async () => {
    const answer = deferred<Inspection>();
    const { desktop, task, id } = await openMkv({ inspectMedia: () => answer.promise });
    desktop.emit({ taskId: id, type: 'status', status: 'running' });
    const running = task();
    answer.resolve({ ok: true, info: mediaInfo('C:\\a.mkv') });
    await settle();
    expect(task()).toBe(running);
  });

  it('changes nothing when the task was removed meanwhile', async () => {
    const answer = deferred<Inspection>();
    const { actions, state, id } = await openMkv({ inspectMedia: () => answer.promise });
    actions.removeTasks([id]);
    const before = state();
    answer.resolve({ ok: true, info: mediaInfo('C:\\a.mkv') });
    await settle();
    expect(state()).toBe(before);
  });
});
