import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

export default {
  workspace: ({ file }) => {
    const video = [file(MEDIA.video)];
    return createWorkspace([
      // `-re` reads the 8 s video in real time, which leaves time to cancel. FFmpeg ignores it when a subtitle track is included.
      createTask('transcode', 'slow', video, { parameters: { customInputArgs: '-re', subtitleMode: 'disable' } }),
      createTask('transcode', 'quick', video, { parameters: { quality: 18 } }),
      createTask('merge', 'untouched', [file(MEDIA.video), file(MEDIA.resources)]),
    ]);
  },

  async run({ app, page, check, screenshot }) {
    const startOnly = async (id) => {
      await page.fill('.task-search input', id);
      await page.waitForCount('.task-row', 1);
      await page.click('.task-row');
      await page.click('.queue-actions button', '开始所选');
    };
    let completed;

    await check('The parameters of a running task are locked', async () => {
      await startOnly('slow');
      await page.waitForCount('.status-running', 1);
      assert.match(await page.text('.parameter-notice'), /执行队列/);
      assert(await page.exists('.parameter-fields:disabled'));
    });

    await check('A running task can be cancelled', async () => {
      await page.click('.task-row button[aria-label="取消任务"]');
      await app.waitForStatus('cancelled', 'slow');
      await screenshot('cancelled');
    });

    await check('Starting the selection runs only the selected task and writes its file', async () => {
      await startOnly('quick');
      await app.waitForStatus('completed', 'quick');
      const { tasks } = await app.savedWorkspace();
      assert.deepEqual(tasks.map((task) => task.status), ['cancelled', 'completed', 'queued']);
      completed = tasks[1];
      assert((await stat(completed.outputPath)).size > 0);
    });

    await check('A completed row can be reset, which unlocks its parameters', async () => {
      await page.click('.task-row.is-selected button[aria-label="重置并编辑"]');
      await app.waitForStatus('queued', 'quick');
      const reset = await app.savedTask('quick');
      assert.equal(reset.parameters.quality, completed.parameters.quality);
      assert.notEqual(reset.outputPath, completed.outputPath);
      assert(await page.exists('.parameter-fields:enabled'));
    });
  },
};
