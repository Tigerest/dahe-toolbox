import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttachmentFile, DesktopApi } from '../../../shared/ipc';
import type { FeatureId } from '../../../shared/types';
import { openWorkspace, settle } from '../testing/openWorkspace';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function openTask(featureId: FeatureId, overrides: Partial<DesktopApi> = {}) {
  const opened = await openWorkspace(overrides);
  opened.actions.selectFeature(featureId);
  opened.actions.addPaths(['C:\\a.mkv']);
  await settle();
  opened.actions.dismissToast();
  const [{ id }] = opened.state().tasks;
  return { ...opened, id, task: () => opened.state().tasks[0] };
}

describe('tracks', () => {
  it('changes a single track', async () => {
    const { actions, id, task } = await openTask('mkv-workshop');
    actions.changeTrack(id, '0:1', { language: 'jpn', defaultTrack: true });
    expect(task().trackOptions?.map((track) => track.language)).toEqual(['und', 'jpn', 'und']);
    expect(task().outputPath).toBe('C:\\a_muxed.mkv');
  });

  it('represents an extraction by the first selected track', async () => {
    const { actions, id, task } = await openTask('track-extract');
    expect(task().outputPath).toBe('C:\\a_track-1_und.aac');
    actions.changeTrack(id, '0:0', { selected: true });
    expect(task().outputPath).toBe('C:\\a_track-0_und.h264');
    actions.selectTracks(id, (track) => track.type === 'subtitles');
    expect(task().trackOptions?.map((track) => track.selected)).toEqual([false, false, true]);
    expect(task().outputPath).toBe('C:\\a_track-2_und.srt');
  });
});

describe('attachments', () => {
  const FONT: AttachmentFile = { path: 'D:\\字体.ttf', size: 9 };

  it('adds, edits and removes them', async () => {
    const { state, actions, id, task } = await openTask('mkv-workshop', { selectAttachments: async () => [FONT] });
    await actions.addAttachments(id);
    const added = task().attachmentOptions?.[1];
    expect(added).toMatchObject({ isNew: true, externalPath: FONT.path, fileName: '字体.ttf', contentType: 'font/ttf', size: 9, selected: true });
    expect(state().toast).toEqual({ message: '已添加 1 个附件，执行任务时写入新 MKV。', kind: 'ok' });

    actions.changeAttachment(id, '0:1', { selected: false });
    expect(task().attachmentOptions?.map((attachment) => attachment.selected)).toEqual([false, true]);
    actions.removeAttachment(id, added!.key);
    expect(task().attachmentOptions?.map((attachment) => attachment.key)).toEqual(['0:1']);
  });

  it('replaces the content of one', async () => {
    const { state, actions, id, task } = await openTask('mkv-workshop', { selectAttachments: async () => [FONT] });
    actions.changeAttachment(id, '0:1', { selected: false });
    await actions.replaceAttachment(id, '0:1');
    expect(task().attachmentOptions).toMatchObject([{ key: '0:1', fileName: 'font.ttf', replacementPath: FONT.path, selected: true }]);
    expect(state().toast).toEqual({ message: '已选择替换内容；附件名称、MIME 与说明仍可单独编辑。', kind: 'ok' });
  });

  it('keeps everything after a cancelled dialog and reports a failed one', async () => {
    let choose = async (): Promise<AttachmentFile[]> => [];
    const { state, actions, id } = await openTask('mkv-workshop', { selectAttachments: () => choose() });
    const before = state();
    await actions.addAttachments(id);
    await actions.replaceAttachment(id, '0:1');
    expect(state()).toBe(before);
    choose = async () => { throw new Error('断开'); };
    await actions.addAttachments(id);
    expect(state().toast).toEqual({ message: '选择附件失败：Error: 断开', kind: 'error' });
  });

  it('does not claim success when the task finished while the dialog was open', async () => {
    let finish = () => undefined as void;
    const { state, actions, desktop, id, task } = await openTask('mkv-workshop', {
      selectAttachments: async () => {
        finish();
        return [FONT];
      },
    });
    finish = () => desktop.emit({ taskId: id, type: 'complete' });
    await actions.addAttachments(id);
    expect(task().attachmentOptions).toHaveLength(1);
    expect(state().toast?.message).toBe('任务处理完成。');
  });
});

describe('chapters', () => {
  it('replaces the chapters of one task', async () => {
    const { actions, id, task } = await openTask('mkv-workshop');
    actions.changeChapters(id, []);
    expect(task().chapterEditions).toEqual([]);
    expect(task().trackOptions).toHaveLength(3);
  });
});
