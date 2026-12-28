import assert from 'node:assert/strict';
import { createWorkspace } from '../lib/workspace.mjs';

const LAYOUT_BY_FEATURE = {
  转码压缩: 'batch',
  无损剪切: 'focused',
  视频合并: 'composition',
  音频工具: 'focused',
  字幕封装: 'focused',
  'MKV 封装编辑': 'composition',
  轨道提取: 'composition',
  'GIF 图片': 'focused',
};

const TRIM_START = 'input[aria-label="剪辑起点"]';
const TRIM_END = 'input[aria-label="剪辑终点"]';
const FRAME_RATE = 'select[aria-label="动图帧率"]';
const FIRST_SELECT = '.parameter-field select';
const FIRST_SWITCH = '.parameter-field input[type="checkbox"]';

export default {
  workspace: () => createWorkspace(),

  async run({ page, check, screenshot }) {
    await check('The empty workspace shows eight features and a fully visible hint', async () => {
      assert.equal(await page.count('.feature-button'), 8);
      assert(await page.evaluate(() => {
        const hint = document.querySelector('.empty-state');
        return hint.getBoundingClientRect().bottom <= hint.parentElement.getBoundingClientRect().bottom + 1;
      }));
      await screenshot('home');
    });

    await check('Every feature explains itself, and its guide opens the matching editor', async () => {
      for (const [label, layout] of Object.entries(LAYOUT_BY_FEATURE)) {
        await page.click('.feature-button', label);
        assert((await page.text('.workflow-guide p')).length > 15, `${label} has a tip`);
        await page.click('.workflow-guide button');
        assert(await page.exists('.parameter-content'), `${label} opens its editor`);
        assert(await page.exists(`.workbench-layout.layout-${layout}`), `${label} uses the ${layout} layout`);
        await page.evaluate(() => { document.querySelector('.workspace-main').scrollTop = 0; });
        await screenshot(`feature-${label}`);
      }
    });

    await check('Trim times survive a change of preset', async () => {
      await page.click('.feature-button', '无损剪切');
      assert(await page.exists('.time-editor'));
      await page.fill(TRIM_START, '00:00:01');
      await page.fill(TRIM_END, '00:00:03');
      await page.click('.feature-preset-choices button', '精确剪切');
      assert.equal(await page.value(TRIM_START), '00:00:01');
      assert.equal(await page.value(TRIM_END), '00:00:03');
    });

    await check('The audio format and codec follow each other, and copying turns loudness off', async () => {
      await page.click('.feature-button', '音频工具');
      await page.click('.tabs-scroll button', '输出');
      await page.fill(FIRST_SELECT, 'mp3');
      await page.click('.tabs-scroll button', '音频');
      assert.equal(await page.value(FIRST_SELECT), 'libmp3lame');
      await page.click(FIRST_SWITCH);
      assert.equal(await page.count(`${FIRST_SWITCH}:checked`), 1);
      await page.fill(FIRST_SELECT, 'copy');
      assert.equal(await page.count(`${FIRST_SWITCH}:checked`), 0);
      assert.match(await page.text('.parameter-notice'), /全部音轨/);
      await page.click('.tabs-scroll button', '输出');
      assert.equal(await page.value(FIRST_SELECT), 'mka');
    });

    await check('The image editor offers a frame rate for GIFs but not for screenshots', async () => {
      await page.click('.feature-button', 'GIF 图片');
      assert(await page.exists(FRAME_RATE));
      await page.click('.feature-preset-choices button', '视频截图');
      assert.match(await page.text('.editor-section-heading'), /截图时刻/);
      assert(!(await page.exists(FRAME_RATE)));
    });
  },
};
