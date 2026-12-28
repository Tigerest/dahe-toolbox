import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { inspectMedia } from '../../electron/mkv/identification';
import { createNewAttachmentOption } from '../../src/domain/resources';
import { describeWithEngines, ENGINES, runEngine } from './support/engines';
import { makeEpisode, SUBTITLE_TEXTS } from './support/media';
import { expectDuration, identify, probe } from './support/probe';
import { exportTask } from './support/queue';
import { createMuxTask, createTask, withSourceInfo } from './support/tasks';
import { useWorkspace } from './support/workspace';

/** Windows allows 255 characters per name. The rest is for what the app appends, such as `_track-3_chi_简体字幕.srt`. */
const LONG_NAME = '很长的名字 '.padEnd(225, 'long name ');

describeWithEngines('file names', () => {
  const workspace = useWorkspace();
  const original = (): string => workspace.file('original.mkv');

  beforeAll(() => makeEpisode(original(), 2));

  describe.each([
    { kind: 'Chinese and spaces', name: '第 01 话 测试 视频' },
    { kind: 'an apostrophe', name: "It's 'quoted'" },
    { kind: 'signs with a meaning elsewhere', name: '100% [1080p] & (50%d) #1; $HOME ^caret^, a=b' },
    { kind: 'more than 260 characters in the path', name: LONG_NAME },
  ])('with $kind', ({ name }) => {
    let source = '';

    beforeAll(async () => {
      source = workspace.file(`${name}.mkv`);
      await copyFile(original(), source);
    });

    it('can be converted and photographed', async () => {
      const video = createTask('video-transcode', 'h264-balanced', [source], { encoderPreset: 'ultrafast' });
      const image = createTask('gif-image', 'thumbnail-jpg', [source]);
      await exportTask(video);
      await exportTask(image);

      expect((await probe(video.outputPath)).streams).toHaveLength(5);
      expect((await readFile(image.outputPath)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    });

    it('can be merged', async () => {
      const task = createTask('video-merge', 'merge-copy', [source, original()]);
      await exportTask(task);

      expectDuration(await probe(task.outputPath), 4);
    });

    it('can be packaged with an attachment of the same name', async () => {
      const attachment = workspace.file(`${name}.txt`);
      await writeFile(attachment, 'content');
      const task = await createMuxTask([source]);
      await exportTask({ ...task, attachmentOptions: [createNewAttachmentOption(attachment)] });

      expect((await inspectMedia(ENGINES, task.outputPath)).tracks).toHaveLength(5);
      const [{ id, file_name }] = (await identify(task.outputPath)).attachments;
      expect(file_name).toBe(`${name}.txt`);
      const extracted = workspace.file('extracted.txt');
      await runEngine('mkvextract', [task.outputPath, 'attachments', `${id}:${extracted}`]);
      expect(await readFile(extracted, 'utf8')).toBe('content');
    });

    it('can have their tracks extracted', async () => {
      const task = await withSourceInfo(createTask('track-extract', 'extract-subtitle-all', [source]));
      await exportTask(task);

      expect(await readFile(task.outputPath, 'utf8')).toContain(SUBTITLE_TEXTS.chinese);
    });
  });
});
