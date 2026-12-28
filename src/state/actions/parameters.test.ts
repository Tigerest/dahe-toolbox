import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '../testing/fakeDesktop';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openQueue(paths = ['C:\\one.mkv', 'C:\\two.mkv', 'C:\\three.mkv'], directory: () => Promise<string | null> = async () => 'D:\\Out') {
  const opened = await openWorkspace({ selectOutputDirectory: directory });
  opened.actions.addPaths(paths);
  opened.actions.dismissToast();
  return { ...opened, ids: opened.state().tasks.map((task) => task.id), outputs: () => opened.state().tasks.map((task) => task.outputPath) };
}

describe('parameters', () => {
  it('changes one task and the output name that follows from it', async () => {
    const { state, actions, ids, outputs } = await openQueue();
    actions.toggleTask(ids[0], false);
    actions.changeParameters({ quality: 18, outputFormat: 'mkv' });
    expect(state().tasks[0].parameters).toMatchObject({ quality: 18, outputFormat: 'mkv' });
    expect(outputs()).toEqual(['C:\\one_converted.mkv', 'C:\\two_converted.mp4', 'C:\\three_converted.mp4']);
    expect(state().draftsByFeature).toEqual({});
  });

  it('changes all selected tasks', async () => {
    const { state, actions, ids } = await openQueue();
    actions.toggleTask(ids[1], true);
    actions.changeParameters({ quality: 30 });
    expect(state().tasks.map((task) => task.parameters.quality)).toEqual([30, 30, 23]);
  });

  it('changes the draft when nothing is selected', async () => {
    const { state, actions } = await openQueue();
    actions.editDraft();
    actions.changeParameters({ quality: 30 });
    actions.changeParameters({ framerate: '24' });
    expect(state().draftsByFeature['video-transcode']).toMatchObject({ quality: 30, framerate: '24', videoCodec: 'libx264' });
    expect(state().tasks.map((task) => task.parameters.quality)).toEqual([23, 23, 23]);
  });

  it('refuses to edit tasks of different features together', async () => {
    const { state, actions } = await openQueue();
    actions.selectFeature('audio-tools');
    actions.addPaths(['C:\\song.wav']);
    actions.toggleVisibleTasks();
    const { tasks } = state();
    actions.changeParameters({ quality: 1 });
    actions.changePreset('audio-mp3');
    actions.resetParameters();
    expect(state().tasks).toBe(tasks);
  });

  it('restores the preset of the selected tasks or the draft', async () => {
    const { state, actions } = await openQueue();
    actions.changeParameters({ quality: 1, outputSuffix: '_x' });
    actions.resetParameters();
    expect(state().tasks[0]).toMatchObject({ outputPath: 'C:\\one_converted.mp4', parameters: { quality: 23 } });
    expect(state().toast).toEqual({ message: '已恢复当前预设参数。', kind: 'ok' });
    actions.editDraft();
    actions.changeParameters({ quality: 1 });
    actions.resetParameters();
    expect(state().draftsByFeature['video-transcode']?.quality).toBe(23);
  });
});

describe('presets', () => {
  it('applies to the selected tasks without repeating an output name', async () => {
    const { state, actions, outputs } = await openQueue(['C:\\one.mkv', 'C:\\one.mp4']);
    actions.toggleVisibleTasks();
    actions.changePreset('stream-copy');
    expect(state().tasks.map((task) => [task.presetId, task.presetName])).toEqual([['stream-copy', '快速重新封装'], ['stream-copy', '快速重新封装']]);
    expect(outputs()).toEqual(['C:\\one_converted.mkv', 'C:\\one_converted_2.mkv']);
    expect(state().presetByFeature['video-transcode']).toBe('h264-balanced');
    expect(state().toast).toEqual({ message: '已将预设应用到所选任务。', kind: 'ok' });
  });

  it('chooses other tracks when an extraction changes its preset', async () => {
    const { state, actions } = await openWorkspace();
    actions.selectFeature('track-extract');
    actions.addPaths(['C:\\a.mkv']);
    await settle();
    actions.changePreset('extract-subtitle-all');
    expect(state().tasks[0].trackOptions?.map((track) => track.selected)).toEqual([false, false, true]);
    expect(state().tasks[0].outputPath).toBe('C:\\a_track-2_und.srt');
  });

  it('changes the draft when nothing is selected, keeping the chosen clip', async () => {
    const { state, actions } = await openWorkspace();
    actions.selectFeature('lossless-trim');
    actions.changeParameters({ trimStart: '00:00:05' });
    actions.changePreset('trim-accurate');
    expect(state().presetByFeature['lossless-trim']).toBe('trim-accurate');
    expect(state().draftsByFeature['lossless-trim']).toMatchObject({ trimStart: '00:00:05', videoCodec: 'libx264' });
  });

  it('returns to the draft when the preset for new tasks changes', async () => {
    const { state, actions } = await openQueue();
    actions.changeDraftPreset('h265-quality');
    expect(state().selectedIds.size).toBe(0);
    expect(state().presetByFeature['video-transcode']).toBe('h265-quality');
    expect(state().tasks[0].presetId).toBe('h264-balanced');
  });
});

describe('output folder', () => {
  it('moves the selected tasks', async () => {
    const { state, actions, ids, outputs } = await openQueue();
    actions.toggleTask(ids[1], true);
    await actions.changeOutputDirectory();
    expect(outputs()).toEqual(['D:\\Out\\one_converted.mp4', 'D:\\Out\\two_converted.mp4', 'C:\\three_converted.mp4']);
    expect(state()).toMatchObject({ outputDirectory: '', toast: { kind: 'ok', message: '已更新所选任务的输出目录。' } });
  });

  it('keeps edits and the asked-for tasks when the workspace changes while the dialog is open', async () => {
    const dialog = deferred<string | null>();
    const { state, actions, ids, outputs } = await openQueue(undefined, () => dialog.promise);
    const moving = actions.changeOutputDirectory();
    actions.changeParameters({ quality: 30 });
    actions.toggleTask(ids[1], false);
    dialog.resolve('D:\\Out');
    await moving;
    expect(outputs()).toEqual(['D:\\Out\\one_converted.mp4', 'C:\\two_converted.mp4', 'C:\\three_converted.mp4']);
    expect(state().tasks[0].parameters.quality).toBe(30);
  });

  it('changes the default for new tasks when nothing is selected', async () => {
    const { state, actions, outputs } = await openQueue();
    actions.editDraft();
    await actions.changeOutputDirectory();
    expect(state().outputDirectory).toBe('D:\\Out');
    expect(outputs()[0]).toBe('C:\\one_converted.mp4');
    actions.resetOutputDirectory();
    expect(state().outputDirectory).toBe('');
  });

  it('keeps everything after a cancelled dialog and reports a failed one', async () => {
    let answer = async (): Promise<string | null> => null;
    const { state, actions } = await openQueue(undefined, () => answer());
    const before = state();
    await actions.changeOutputDirectory();
    expect(state()).toBe(before);
    answer = async () => { throw new Error('断开'); };
    await actions.changeOutputDirectory();
    expect(state().toast).toEqual({ message: '更改输出目录失败：Error: 断开', kind: 'error' });
    await actions.chooseOutputDirectory();
    expect(state().toast).toEqual({ message: '选择目录失败：Error: 断开', kind: 'error' });
  });
});
