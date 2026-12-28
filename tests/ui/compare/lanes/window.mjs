import { MEDIA } from '../../lib/media.mjs';
import { createTask, createWorkspace } from '../../lib/workspace.mjs';

export const windowLane = {
  name: 'window',
  workspace: ({ file }) => createWorkspace([createTask('mkv', 'resources', [file(MEDIA.resources)])]),
  async play({ page, capture, captureWithInteraction }) {
    await capture('start', { withWindow: true });
    await captureWithInteraction('start');
    await page.click('.help-toggle');
    await capture('help hidden');
    await page.click('button[aria-label="收起参数区"]');
    await capture('editor collapsed', { withWindow: true });
    await page.click('button[aria-label="展开参数区"]');
    await page.click('.help-toggle');

    await page.click('.feature-button', '无损剪切');
    await page.click('.feature-preset-choices button', '精确剪切');
    await capture('second preset');
    await captureWithInteraction('second preset');
    await page.click('.feature-button', 'GIF 图片');
    await page.click('.feature-preset-choices button', '视频截图');
    await capture('screenshot preset');

    await page.click('.title-settings');
    await capture('diagnostics', { withWindow: true });
    await page.evaluate(() => document.querySelectorAll('.hardware-details').forEach((details) => { details.open = true; }));
    await capture('diagnostics with logs');
    await captureWithInteraction('diagnostics with logs');
    await page.click('.diagnostics-help button');
    await page.waitForCount('.toast', 1);
    await capture('diagnostics repeated', { keepToast: true });
    await page.press('Escape');

    await page.setViewport(1080, 680);
    await page.click('.feature-button', '转码压缩');
    await capture('narrow window');
    await page.click('.workflow-guide button');
    await capture('narrow window, editor');
    await page.click('.feature-button', 'MKV 封装编辑');
    await page.click('.task-row');
    await page.waitForCount('.track-row', 4);
    await capture('narrow window, tracks');
    await page.setViewport(3840, 2088);
    await capture('4K window, tracks');
    await page.click('.feature-button', '转码压缩');
    await capture('4K window');
  },
};
