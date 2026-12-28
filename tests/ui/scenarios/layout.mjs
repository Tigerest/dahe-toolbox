import assert from 'node:assert/strict';
import { MEDIA } from '../lib/media.mjs';
import { createTask, createWorkspace } from '../lib/workspace.mjs';

const PANEL = '.parameter-panel';
const HANDLE = '.panel-resize-handle';

const scrollToTop = () => { document.querySelector('.workspace-main').scrollTop = 0; };

export default {
  workspace: ({ file }) => createWorkspace([
    createTask('mkv', 'resources', [file(MEDIA.resources)]),
    ...['one', 'two', 'three', 'four', 'five'].map((id) => createTask('transcode', id, [file(MEDIA.video)])),
  ]),

  async run({ app, page, check, screenshot }) {
    const panelHeight = async () => {
      await page.nextFrame();
      return (await page.bounds(PANEL)).height;
    };
    let chosenHeight;

    await check('The editor grows by dragging its handle and by pressing arrow keys', async () => {
      await page.click('.feature-button', 'MKV 封装编辑');
      const initial = await panelHeight();
      await page.dragBy(HANDLE, { y: -120 });
      const dragged = await panelHeight();
      assert(dragged >= initial + 115, `${initial} px dragged to ${dragged} px`);
      await page.press('ArrowUp');
      chosenHeight = await panelHeight();
      assert(chosenHeight > dragged, `${dragged} px, then ${chosenHeight} px`);
      await screenshot('expanded-editor');
    });

    await check('The chosen height is remembered for the feature', async () => {
      await page.waitFor(
        'the height to be saved',
        (height) => JSON.parse(localStorage.getItem('dahe.editor-heights.v1'))?.['mkv-workshop'] === height,
        chosenHeight,
      );
      await app.reload();
      assert.equal(await page.evaluate((selector) => document.querySelector(selector).dataset.feature, PANEL), 'mkv-workshop');
      assert.equal(await panelHeight(), chosenHeight);
    });

    await check('The default height can be restored', async () => {
      await page.click('.panel-resize-toolbar button', '默认高度');
      assert(await panelHeight() < chosenHeight);
    });

    await check('A window of 1080 × 680 needs no horizontal scrolling and reaches the output settings', async () => {
      await page.click('.feature-button', '转码压缩');
      await page.setViewport(1080, 680);
      await page.nextFrame();
      await page.evaluate(scrollToTop);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await screenshot('compact-queue');
      await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: 'end' }), PANEL);
      await page.click('.tabs-scroll button', '输出');
      const { right, bottom } = await page.bounds('.panel-output-location button');
      assert(right <= 1080 && bottom <= 680, `the button ends at ${right}, ${bottom}`);
      await screenshot('compact-output');
    });

    await check('The guide scrolls its editor into view', async () => {
      await page.click('.feature-button', '无损剪切');
      await page.click('.workflow-guide button');
      await page.waitFor('the editor to be fully visible', (selector) => {
        const { top, bottom } = document.querySelector(selector).getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      }, PANEL);
    });

    await check('A 4K window gives the space to the editor and keeps the queue compact', async () => {
      await page.click('.feature-button', 'MKV 封装编辑');
      await page.setViewport(3840, 2088);
      await page.nextFrame();
      await page.evaluate(scrollToTop);
      const queue = await page.bounds('.task-table-shell');
      assert(await panelHeight() > 1300, 'the editor gets most of the height');
      assert(queue.height < 260, `the queue takes ${queue.height} px`);
      await screenshot('large-window');
      await page.resetViewport();
    });
  },
};
