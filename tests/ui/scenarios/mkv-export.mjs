import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

const TASK = 'muxed';
const START = ['.queue-actions button', '开始所选'];

const countTracks = (info, type) => info.tracks.filter((track) => track.type === type).length;

export default {
  workspace: ({ file }) => createWorkspace([createTask('mkv', TASK, [file(MEDIA.resources)])], { featureId: 'mkv-workshop' }),

  async run({ app, page, check, file, screenshot }) {
    const dragSubtitle = async () => {
      const drag = await page.dragFiles([file(MEDIA.subtitle)], '.track-row');
      await page.waitForCount('.track-drop-overlay', 1);
      return drag;
    };
    let original;
    let edited;
    let reset;
    let firstExport;
    const occupiedPath = file(`${TASK}_2.mkv`);
    const occupiedContent = Buffer.from('An existing export must not be overwritten.');

    await check('Dropping a subtitle on the track list adds it to the task, once', async () => {
      await page.click('.task-row');
      await page.waitForCount('.track-row', 4);
      assert.match(await page.text('.track-import-toolbar button'), /添加轨道/);
      original = await app.savedTask(TASK);
      const firstDrag = await dragSubtitle();
      await screenshot('track-drop');
      await firstDrag.drop();
      await page.waitForCount('.track-row', 5);
      await (await dragSubtitle()).drop();
      await page.waitFor('the duplicate to be reported', () => document.querySelector('.toast')?.textContent.includes('所选文件已在当前任务中'));
      assert.equal(await page.count('.track-row'), 5);
      assert.equal((await app.savedWorkspace()).tasks.length, 1);
    });

    await check('Tracks can be removed and restored without touching attachments or chapters', async () => {
      await page.click('button[aria-label="移除轨道 0:2"]');
      await page.click('button[aria-label="恢复轨道 0:2"]');
      await page.click('button[aria-label="移除轨道 0:2"]');
      edited = await app.savedTask(TASK);
      assert.deepEqual(edited.sources, [file(MEDIA.resources), file(MEDIA.subtitle)]);
      assert.deepEqual(edited.trackOptions.filter((track) => !track.selected).map((track) => track.key), ['0:2']);
      assert.deepEqual(edited.attachmentOptions, original.attachmentOptions);
      assert.deepEqual(edited.chapterEditions, original.chapterEditions);
    });

    await check('Added tracks are still there after a restart of the page', async () => {
      await app.reload();
      await page.click('.task-row');
      await page.waitForCount('.track-row', 5);
    });

    await check('The exported MKV has the added subtitle, not the removed audio, and all resources', async () => {
      await page.click(...START);
      await app.waitForStatus('completed', TASK);
      const output = await app.inspect(edited.outputPath);
      assert.equal(countTracks(output, 'audio'), 1);
      assert.equal(countTracks(output, 'subtitles'), 2);
      assert.equal(output.attachments.length, 2);
      assert.equal(output.chapterEditions.length, original.chapterEditions.length);
      assert.equal((await app.inspect(file(MEDIA.resources))).tracks.length, 4, 'the source is unchanged');
      firstExport = await readFile(edited.outputPath);
    });

    await check('Resetting keeps every edit and picks a file name that is free on disk', async () => {
      await writeFile(occupiedPath, occupiedContent);
      await page.click('.completed-edit-notice button', '重置并编辑');
      await app.waitForStatus('queued', TASK);
      reset = await app.savedTask(TASK);
      assert.equal(reset.progress, 0);
      assert.equal(reset.parameters.overwrite, false);
      assert(![edited.outputPath, occupiedPath].includes(reset.outputPath), reset.outputPath);
      assert(reset.previousOutputs.includes(edited.outputPath));
      assert.deepEqual(reset.trackOptions, edited.trackOptions);
      assert.deepEqual(reset.chapterEditions, edited.chapterEditions);
    });

    await check('Restoring the preset keeps the free file name, also after a restart of the page', async () => {
      await page.click('button[aria-label="恢复当前预设参数"]');
      assert.equal((await app.savedTask(TASK)).outputPath, reset.outputPath);
      await app.reload();
      await page.click('.task-row');
      await page.waitForCount('.track-row', 5);
      const { outputPath, previousOutputs } = await app.savedTask(TASK);
      assert.deepEqual({ outputPath, previousOutputs }, { outputPath: reset.outputPath, previousOutputs: reset.previousOutputs });
    });

    await check('Exporting again writes the new edit and leaves the earlier files alone', async () => {
      await page.fill('.track-name input', '重置后继续编辑');
      await page.click(...START);
      await app.waitForStatus('completed', TASK);
      const output = await app.inspect(reset.outputPath);
      assert(output.tracks.some((track) => track.name === '重置后继续编辑'));
      assert(firstExport.equals(await readFile(edited.outputPath)), 'the first export is unchanged');
      assert(occupiedContent.equals(await readFile(occupiedPath)), 'the unrelated file is unchanged');
    });
  },
};
