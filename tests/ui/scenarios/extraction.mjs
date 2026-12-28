import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { MEDIA } from '../lib/media.mjs';
import { createWorkspace } from '../lib/workspace.mjs';

const PRESET = '.task-preset-picker select';
const START = ['.queue-actions button', '开始所选'];

const outputPaths = (tasks) => tasks.map((task) => task.outputPath);

function firstFreeName(filePath, taken) {
  for (let number = 2; ; number++) {
    const candidate = filePath.replace(/(\.[^.]+)$/, `_${number}$1`);
    if (!taken.includes(candidate)) return candidate;
  }
}

export default {
  workspace: () => createWorkspace([], { featureId: 'track-extract' }),

  async run({ app, page, check, file }) {
    const savedTasks = async () => (await app.savedWorkspace()).tasks;
    const occupiedContent = Buffer.from('An existing extracted subtitle must be preserved.');
    let ids;
    let occupiedPath;
    let resetPaths;

    await check('A copied task keeps its own file names when the preset changes', async () => {
      await page.dropFiles([file(MEDIA.video)], '.task-table-shell');
      await page.waitForCount('.track-row', 4);
      await page.click('.task-row.is-selected button[aria-label="复制任务"]');
      await page.waitForCount('.task-row', 2);
      await page.click('.task-row:first-child input');
      assert.equal(await page.count('.task-row.is-selected'), 2);
      await page.click('.tabs-scroll button', '概览');
      await page.fill(PRESET, 'extract-subtitle-all');
      const tasks = await savedTasks();
      assert.notEqual(...outputPaths(tasks));
      for (const task of tasks) {
        const types = task.trackOptions.filter((track) => track.selected).map((track) => track.type);
        assert.deepEqual(types, ['subtitles']);
      }
      ids = tasks.map((task) => task.id);
    });

    await check('Both tasks extract their subtitle', async () => {
      await page.click(...START);
      await app.waitForStatus('completed', ...ids);
      for (const outputPath of outputPaths(await savedTasks())) assert((await stat(outputPath)).size > 0, outputPath);
    });

    await check('Resetting both tasks avoids files that exist on disk', async () => {
      const paths = outputPaths(await savedTasks());
      occupiedPath = firstFreeName(paths[0], paths);
      await writeFile(occupiedPath, occupiedContent);
      await page.click('.queue-actions button', '重置已完成');
      await app.waitForStatus('queued', ...ids);
      resetPaths = outputPaths(await savedTasks());
      assert(!resetPaths.includes(occupiedPath), occupiedPath);
    });

    await check('Switching presets back and forth keeps the checked file names', async () => {
      await page.click('.tabs-scroll button', '概览');
      await page.fill(PRESET, 'extract-audio-all');
      await page.fill(PRESET, 'extract-subtitle-all');
      assert.deepEqual(outputPaths(await savedTasks()), resetPaths);
    });

    await check('Extracting again leaves the existing file alone', async () => {
      await page.click(...START);
      await app.waitForStatus('completed', ...ids);
      for (const outputPath of resetPaths) assert((await stat(outputPath)).size > 0, outputPath);
      assert(occupiedContent.equals(await readFile(occupiedPath)));
    });
  },
};
