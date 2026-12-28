import { copyFile } from 'node:fs/promises';
import { MEDIA } from '../../lib/media.mjs';
import { createTask, createWorkspace } from '../../lib/workspace.mjs';

export const mkvLane = {
  name: 'mkv',
  volatileProgress: true,
  workspace: ({ file }) => createWorkspace([
    createTask('mkv', 'muxed', [file(MEDIA.resources)]),
    createTask('mkv', 'other', [file(MEDIA.video)]),
  ], { featureId: 'mkv-workshop' }),
  async play({ app, page, capture, captureWithInteraction, file }) {
    const showResources = (name) => page.click('.resource-tabs button', name);

    await page.click('.table-heading input');
    await capture('two MKV tasks selected');
    await page.click('.task-row:first-child');
    await page.waitForCount('.track-row', 4);
    await capture('tracks', { withWindow: true });
    await captureWithInteraction('tracks');
    const drag = await page.dragFiles([file(MEDIA.subtitle)], '.track-row');
    await page.waitForCount('.track-drop-overlay', 1);
    await capture('subtitle over the tracks');
    await drag.drop();
    await page.waitForCount('.track-row', 5);
    await page.click('button[aria-label="移除轨道 0:2"]');
    await page.fill('.track-name input', '对比用的名称');
    await page.click('.track-flags button', '强制');
    await capture('tracks edited');

    await showResources('附件');
    await capture('attachments', { withWindow: true });
    await captureWithInteraction('attachments');
    await page.click('.attachment-row:nth-child(2) input[type="checkbox"]');
    await capture('attachment removed');
    await showResources('章节');
    await capture('nested chapters', { withWindow: true });
    await captureWithInteraction('nested chapters');
    await page.click('.chapter-actions button[title="增加另一种语言的章节标题"]');
    await page.click('.chapter-actions button[title="增加下级章节"]');
    await page.click('.chapter-flags button', '隐藏');
    await capture('chapters edited');
    await page.click('.chapter-edition .edition-flags button[title="删除整个章节版本"]');
    await capture('no chapters');
    await captureWithInteraction('no chapters');
    await page.click('.chapter-editor button', '创建第一章');
    await capture('first chapter');

    for (const tab of ['概览', '输出', '高级']) {
      await page.click('.tabs-scroll button', tab);
      await capture(`MKV task ${tab}`);
    }
    await page.click('.tabs-scroll button', '输入');
    await showResources('轨道');
    await page.dragBy('.panel-resize-handle', { y: -120 });
    await capture('editor enlarged');
    await page.click('.panel-resize-toolbar button', '默认高度');

    await page.click('.queue-actions button', '开始所选');
    await app.waitForStatus('completed', 'muxed');
    await capture('MKV exported');
    await copyFile(file(MEDIA.subtitle), file('muxed_2.mkv'));
    await page.click('.completed-edit-notice button', '重置并编辑');
    await app.waitForStatus('queued', 'muxed');
    await capture('MKV task reset');
  },
};
