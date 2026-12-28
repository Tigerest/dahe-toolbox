import assert from 'node:assert/strict';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

const row = (position) => `.task-row:nth-child(${position})`;

const QUALITY = '.parameter-field input[type="range"]';
const SEARCH = '.task-search input';

export default {
  workspace: ({ file }) => {
    const video = [file(MEDIA.video)];
    return createWorkspace([
      createTask('transcode', 'first', video),
      createTask('transcode', 'second', video),
      createTask('audio', 'broken', video, { status: 'failed', error: '测试：上一次执行失败', progress: 42, speed: '2x' }),
      createTask('transcode', 'done', video, { status: 'completed', progress: 100 }),
      createTask('mkv', 'resources', [file(MEDIA.resources)]),
      createTask('merge', 'merge', [file(MEDIA.video), file(MEDIA.resources)]),
    ]);
  },

  async run({ app, page, check, file }) {
    const searchAndSelect = async (text) => {
      await page.fill(SEARCH, text);
      await page.waitForCount('.task-row', 1);
      await page.click('.task-row');
    };

    await check('Tasks of different features cannot be edited together', async () => {
      await page.click(`${row(1)} input`);
      await page.click(`${row(3)} input`);
      assert.match(await page.text('.parameter-notice'), /不同功能/);
      assert(await page.exists('.parameter-fields:disabled'));
      await page.click('.parameter-scope button');
      assert.equal(await page.count('.task-row.is-selected'), 0);
    });

    await check('A batch edit changes only the selected tasks', async () => {
      await page.click(`${row(1)} input`);
      await page.click(`${row(2)} input`);
      assert.equal(await page.count('.task-row.is-selected'), 2);
      await page.click('.tabs-scroll button', '视频');
      await page.fill('.parameter-field select', 'libx264');
      await page.fill(QUALITY, '18');
      assert.equal(await page.value(QUALITY), '18');
      const { tasks } = await app.savedWorkspace();
      assert.deepEqual(tasks.slice(0, 3).map((task) => task.parameters.quality), [18, 18, 23]);
    });

    await check('Retrying a failed task clears the traces of the failure', async () => {
      await page.fill(SEARCH, 'broken');
      await page.waitForCount('.task-row', 1);
      await page.click('.task-row button[aria-label="重试任务"]');
      const { status, progress, error, speed } = await app.savedTask('broken');
      assert.deepEqual({ status, progress, error, speed }, { status: 'queued', progress: 0, error: undefined, speed: undefined });
    });

    await check('Removed tasks can be restored', async () => {
      await page.click('.queue-actions button', '移除所选');
      const remaining = (await app.savedWorkspace()).tasks.map((task) => task.id);
      assert.deepEqual(remaining, ['first', 'second', 'done', 'resources', 'merge']);
      await page.click('.status-bar button', '撤销移除');
      assert.equal((await app.savedWorkspace()).tasks.length, 6);
    });

    await check('A completed task is read-only', async () => {
      await searchAndSelect('done.mkv');
      assert.match(await page.text('.parameter-notice'), /已完成/);
      assert(await page.exists('.parameter-fields:disabled'));
    });

    await check('The segments of a merge can be reordered', async () => {
      await searchAndSelect('同规格无损合并');
      assert.match(await page.text('.input-source-heading'), /合并顺序/);
      await page.click('.input-source-row button[title="向后移动"]');
      assert.deepEqual((await app.savedTask('merge')).sources, [file(MEDIA.resources), file(MEDIA.video)]);
    });

    await check('Dropping the same file twice creates two tasks with different outputs', async () => {
      await page.click('.feature-button', '转码压缩');
      await page.dropFiles([file(MEDIA.video)], '.task-table-shell');
      await page.waitForCount('.task-row', 7);
      await page.dropFiles([file(MEDIA.video)], '.task-table-shell');
      await page.waitForCount('.task-row', 8);
      const [once, twice] = (await app.savedWorkspace()).tasks.slice(-2);
      assert.deepEqual([once.sources, twice.sources], [[file(MEDIA.video)], [file(MEDIA.video)]]);
      assert.notEqual(once.outputPath, twice.outputPath);
      assert.equal(await page.count('.task-row.is-selected'), 1);
    });
  },
};
