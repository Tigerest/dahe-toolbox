import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../../shared/ipc';
import type { FeatureId, MediaTask, PersistedTaskState } from '../../shared/types';
import { DEFAULT_PARAMETERS, defaultPresets, getFeature } from '../domain/features';
import { createTasks } from '../domain/tasks';
import { restoreWorkspace } from './persistence';
import { mediaInfo } from './testing/fakeDesktop';
import { openWorkspace, settle } from './testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function savedTask(id: string, featureId: FeatureId = 'video-transcode', changes: object = {}): MediaTask {
  const feature = getFeature(featureId);
  const [task] = createTasks({ feature, preset: feature.presets[0], inputPaths: [`C:\\Media\\${id}.mkv`], idFactory: () => id });
  return { ...task, ...changes };
}

function savedState(tasks: unknown[], changes: object = {}): PersistedTaskState {
  return JSON.parse(JSON.stringify({
    version: 1,
    tasks,
    selectedFeatureId: 'video-transcode',
    selectedPresetByFeature: {},
    draftsByFeature: {},
    outputDirectory: '',
    ...changes,
  }));
}

function restoredTask(changes: object): MediaTask | undefined {
  return restoreWorkspace(savedState([savedTask('one', 'video-transcode', changes)])).tasks?.[0];
}

describe('reading a saved workspace', () => {
  it('leaves everything at its default when nothing was saved', () => {
    expect(restoreWorkspace(null)).toEqual({});
    expect(restoreWorkspace('damaged')).toEqual({});
    expect(restoreWorkspace({ tasks: 'damaged', selectedFeatureId: null, selectedPresetByFeature: 1, draftsByFeature: null, outputDirectory: 4 })).toEqual({});
  });

  it('restores a complete workspace unchanged', () => {
    const task = savedTask('one', 'video-transcode', { status: 'completed', progress: 100, previousOutputs: ['C:\\old.mp4'] });
    const drafts = { 'audio-tools': { ...DEFAULT_PARAMETERS, quality: 18 } };
    expect(restoreWorkspace(savedState([task], {
      selectedFeatureId: 'audio-tools',
      selectedPresetByFeature: { 'audio-tools': 'audio-mp3' },
      draftsByFeature: drafts,
      outputDirectory: 'D:\\Out',
    }))).toEqual({
      tasks: [task],
      featureId: 'audio-tools',
      presetByFeature: { ...defaultPresets(), 'audio-tools': 'audio-mp3' },
      draftsByFeature: drafts,
      outputDirectory: 'D:\\Out',
    });
  });

  it('requeues a task that was interrupted while running', () => {
    expect(restoredTask({ status: 'running', progress: 60 })).toMatchObject({
      status: 'queued',
      progress: 0,
      error: '上次运行被中断，已恢复为等待状态',
    });
  });

  it.each([
    ['no id', { id: undefined }],
    ['an unknown feature', { featureId: 'removed-feature' }],
    ['a feature named like an object method', { featureId: 'toString' }],
    ['an unknown engine', { engine: 'handbrake' }],
    ['no sources', { sources: [] }],
    ['a source that is not text', { sources: [1] }],
    ['too many sources', { sources: Array.from({ length: 201 }, (_, index) => `C:\\${index}.mkv`) }],
    ['no parameters', { parameters: null }],
    ['an unknown status', { status: 'lost' }],
    ['no progress', { progress: null }],
  ])('drops a task with %s', (_name, changes) => {
    expect(restoredTask(changes)).toBeUndefined();
  });

  it('drops entries that are not tasks and keeps the others', () => {
    expect(restoreWorkspace(savedState([null, 3, 'x', [], savedTask('good')])).tasks?.map((task) => task.id)).toEqual(['good']);
  });

  it('fills in missing or damaged parameters and keeps unknown ones', () => {
    expect(restoredTask({ parameters: { quality: 18, trimStart: null, deinterlace: 'yes', fromNewerVersion: 1 } })?.parameters)
      .toEqual({ ...DEFAULT_PARAMETERS, quality: 18, fromNewerVersion: 1 });
  });

  it('drops optional fields of the wrong type', () => {
    const damaged = { error: { code: 1 }, speed: 2, etaSeconds: '9', inspectionError: [], previousOutputs: 'C:\\a.mp4' };
    expect(restoredTask(damaged)).toEqual(savedTask('one'));
    expect(restoredTask({ previousOutputs: ['C:\\a.mp4', 5] })?.previousOutputs).toEqual(['C:\\a.mp4']);
  });

  describe('with chapters that 1.3.0 saved', () => {
    const title = (key: string, text: string, language = 'chi', languageIetf?: string) => ({ key, title: text, language, languageIetf });
    /** One chapter with a nested one. In the task, 1.3.0 put its own prefix in front of every key. */
    const editions = (prefix: string, main: object, nested: object) => [{
      key: 'e', sourceIndex: 0,
      chapters: [{ key: 'c', displays: [{ ...title(`${prefix}edition:0:chapter:0:display:0`, ''), ...main }], children: [
        { key: 'n', displays: [{ ...title(`${prefix}edition:0:chapter:0:child:0:display:0`, ''), ...nested }], children: [] },
      ] }],
    }];
    const muxTask = (source: unknown, edited: unknown) => savedTask('mux', 'mkv-workshop', {
      inspectionStatus: 'ready', trackOptions: [], attachmentOptions: [],
      sourceInfo: [{ ...mediaInfo('C:\\Media\\mux.mkv'), chapterEditions: source }],
      chapterEditions: edited,
    });
    const restored = (task: MediaTask, changes: object = {}) => restoreWorkspace(savedState([task], changes)).tasks?.[0];

    it('resolves the escapes in titles, once', () => {
      const saved = (text: string) => muxTask(editions('', { title: text }, { title: text }), editions('0:edition:0:chapter:0:', { title: text }, { title: text }));
      expect(restored(saved('Tom &amp; Jerry &lt;1&gt;'))).toEqual(saved('Tom & Jerry <1>'));
      expect(restored(saved('typed: &amp;'), { plainChapterTitles: true })).toEqual(saved('typed: &amp;'));
    });

    it('drops the IETF tag of a language that was changed', () => {
      const source = editions('', { languageIetf: 'zh-Hant' }, { languageIetf: 'zh-Hans' });
      const prefix = '0:edition:0:chapter:0:';
      expect(restored(muxTask(source, editions(prefix, { language: 'jpn', languageIetf: 'zh-Hant' }, { languageIetf: 'zh-Hans' })))?.chapterEditions)
        .toEqual(editions(prefix, { language: 'jpn', languageIetf: undefined }, { languageIetf: 'zh-Hans' }));
      const retagged = muxTask(source, editions(prefix, { language: 'jpn', languageIetf: 'ja' }, { language: 'eng', languageIetf: 'en-GB' }));
      expect(restored(retagged)).toEqual(retagged);
    });

    it('leaves damaged chapters as they are', () => {
      const damaged = muxTask(editions('', {}, {}), [{ key: 'e', sourceIndex: 0, chapters: [{ displays: null }] }]);
      expect(restored(damaged)).toEqual(damaged);
    });
  });

  it('takes the engine from the feature', () => {
    expect(restoredTask({ engine: 'mkvmerge' })?.engine).toBe('ffmpeg');
  });

  it('survives presets and drafts that are damaged or belong to unknown features', async () => {
    const { state, actions } = await openWorkspace({
      loadTaskState: async () => savedState([], {
        selectedFeatureId: 'removed-feature',
        selectedPresetByFeature: { 'video-transcode': 'removed-preset', 'audio-tools': 7, 'removed-feature': 'x' },
        draftsByFeature: { 'video-transcode': 'damaged', 'audio-tools': { quality: 18 }, 'removed-feature': { quality: 1 } },
      }),
    });
    expect(state().featureId).toBe('video-transcode');
    expect(state().presetByFeature['audio-tools']).toBe(defaultPresets()['audio-tools']);
    actions.addPaths(['C:\\a.mkv']);
    expect(state().tasks[0].presetId).toBe('h264-balanced');
    actions.selectFeature('audio-tools');
    expect(state().draftsByFeature['audio-tools']).toEqual({ ...DEFAULT_PARAMETERS, quality: 18 });
    actions.addPaths(['C:\\a.mkv']);
    expect(state().tasks).toHaveLength(2);
  });

  it.each([
    ['never read', {}],
    ['without tracks', { sourceInfo: [mediaInfo('C:\\Media\\mux.mkv')], attachmentOptions: [], chapterEditions: [] }],
    ['without chapters', { sourceInfo: [mediaInfo('C:\\Media\\mux.mkv')], trackOptions: [], attachmentOptions: [] }],
    ['with damaged tracks', { sourceInfo: [mediaInfo('C:\\Media\\mux.mkv')], trackOptions: [null], attachmentOptions: [], chapterEditions: [] }],
  ])('reads an MKV task saved %s again', async (_name, resources) => {
    const inspectMedia = vi.fn(async (path: string) => ({ ok: true as const, info: mediaInfo(path) }));
    const { state } = await openWorkspace({
      inspectMedia,
      loadTaskState: async () => savedState([savedTask('mux', 'mkv-workshop', { inspectionStatus: 'ready', ...resources }), savedTask('plain')]),
    });
    expect(inspectMedia.mock.calls).toEqual([['C:\\Media\\mux.mkv']]);
    expect(state().tasks[0]).toMatchObject({ inspectionStatus: 'ready', trackOptions: [{ key: '0:0' }, { key: '0:1' }, { key: '0:2' }] });
  });

  it('does not read an MKV task again when everything was saved', async () => {
    const inspectMedia = vi.fn();
    const resources = { inspectionStatus: 'ready', sourceInfo: [mediaInfo('C:\\Media\\cut.mkv')], trackOptions: [] };
    await openWorkspace({ inspectMedia, loadTaskState: async () => savedState([savedTask('cut', 'track-extract', resources)]) });
    expect(inspectMedia).not.toHaveBeenCalled();
  });
});

describe('autosave', () => {
  async function openSaving(answer: () => Promise<Outcome> = async () => ({ ok: true })) {
    const saveTaskState = vi.fn((_state: PersistedTaskState) => answer());
    return { saveTaskState, ...await openWorkspace({ saveTaskState }) };
  }

  it('waits for 350 ms without changes and writes the original shape', async () => {
    const { saveTaskState, state, actions } = await openSaving();
    actions.selectFeature('audio-tools');
    await vi.advanceTimersByTimeAsync(300);
    actions.changeDraftPreset('audio-mp3');
    expect(state().saveStatus).toBe('正在保存…');
    await vi.advanceTimersByTimeAsync(349);
    expect(saveTaskState).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(state().saveStatus).toBe('工作区已自动保存');
    expect(saveTaskState.mock.calls).toEqual([[{
      version: 1,
      plainChapterTitles: true,
      tasks: state().tasks,
      selectedFeatureId: 'audio-tools',
      selectedPresetByFeature: { ...defaultPresets(), 'audio-tools': 'audio-mp3' },
      draftsByFeature: state().draftsByFeature,
      outputDirectory: '',
    }]]);
  });

  it('saves a change at once when the window closes', async () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const { saveTaskState, actions } = await openSaving();
    await vi.advanceTimersByTimeAsync(350);
    saveTaskState.mockClear();
    page.dispatchEvent(new Event('beforeunload'));
    expect(saveTaskState).not.toHaveBeenCalled();
    actions.selectFeature('audio-tools');
    page.dispatchEvent(new Event('beforeunload'));
    expect(saveTaskState.mock.calls).toMatchObject([[{ selectedFeatureId: 'audio-tools' }]]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveTaskState).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('ignores changes that are not saved', async () => {
    const { saveTaskState, actions } = await openSaving();
    await vi.advanceTimersByTimeAsync(350);
    saveTaskState.mockClear();
    actions.setQuery('x');
    actions.notify('提示');
    actions.openPanel('video');
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveTaskState).not.toHaveBeenCalled();
  });

  it('does not save before the saved workspace was read', async () => {
    const saveTaskState = vi.fn(async () => ({ ok: true as const }));
    const { actions } = await openWorkspace({ saveTaskState, loadTaskState: () => new Promise(() => undefined) });
    actions.selectFeature('audio-tools');
    await vi.advanceTimersByTimeAsync(5000);
    expect(saveTaskState).not.toHaveBeenCalled();
  });

  it('reports a refused save once until saving works again', async () => {
    let outcome: Outcome = { ok: false, error: '磁盘已满' };
    const { state, actions } = await openSaving(async () => outcome);
    const saveAgain = async () => {
      actions.dismissToast();
      actions.selectFeature(state().featureId === 'gif-image' ? 'video-merge' : 'gif-image');
      await vi.advanceTimersByTimeAsync(350);
      return state().toast?.message;
    };
    expect(await saveAgain()).toBe('任务状态保存失败：磁盘已满');
    expect(state().saveStatus).toBe('自动保存失败');
    expect(await saveAgain()).toBeUndefined();
    expect(state().saveStatus).toBe('自动保存失败');
    outcome = { ok: true };
    expect(await saveAgain()).toBeUndefined();
    expect(state().saveStatus).toBe('工作区已自动保存');
    outcome = { ok: false, error: '只读' };
    expect(await saveAgain()).toBe('任务状态保存失败：只读');
  });

  it('reports a save request that failed', async () => {
    const { state } = await openSaving(async () => { throw new Error('断开'); });
    await vi.advanceTimersByTimeAsync(350);
    await settle();
    expect(state()).toMatchObject({ saveStatus: '自动保存失败', toast: { kind: 'error', message: '自动保存失败：Error: 断开' } });
  });
});
