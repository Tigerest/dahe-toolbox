import { MEDIA } from '../../lib/media.mjs';
import { createTask, createWorkspace } from '../../lib/workspace.mjs';

const SEARCH = '.task-search input';

export const queueLane = {
  name: 'queue',
  workspace: ({ file }) => {
    const video = [file(MEDIA.video)];
    return createWorkspace([
      createTask('transcode', 'waiting', video),
      createTask('transcode', 'paused', video, { status: 'paused', progress: 30 }),
      createTask('audio', 'broken', video, { status: 'failed', error: '测试：上一次执行失败', progress: 42, speed: '2x' }),
      createTask('transcode', 'stopped', video, { status: 'cancelled', progress: 12 }),
      createTask('transcode', 'done', video, { status: 'completed', progress: 100 }),
      createTask('transcode', 'interrupted', video, { status: 'running', progress: 55 }),
      createTask('merge', 'merge', [file(MEDIA.video), file(MEDIA.resources)]),
      createTask('mkv', 'missing', [file('missing.mkv')]),
      createTask('mkv', 'resources', [file(MEDIA.resources)]),
    ]);
  },
  async play({ page, capture, captureWithInteraction, file }) {
    const selectOnly = async (text) => {
      await page.fill(SEARCH, text);
      await page.waitForCount('.task-row', 1);
      await page.click('.task-row');
    };
    const row = (position) => `.task-row:nth-child(${position}) input`;

    await page.waitForCount('.task-row', 9);
    await capture('every status as cards');
    await captureWithInteraction('every status as cards');
    await page.click('.feature-button', '轨道提取');
    await capture('every status as a table');
    await page.click('.feature-button', '转码压缩');
    await page.click(row(1));
    await page.click(row(2));
    await capture('two tasks selected');
    await page.click(row(3));
    await capture('different features selected');
    await page.click('.table-heading input');
    await capture('all tasks selected');

    await selectOnly('测试：上一次执行失败');
    await capture('failed task');
    await page.click('.task-row button[aria-label="重试任务"]');
    await capture('failed task retried', { keepToast: true });
    await selectOnly('stopped');
    await capture('cancelled task');
    await selectOnly('done.mkv');
    await capture('completed task');
    await selectOnly('interrupted');
    await capture('interrupted task');
    await selectOnly('同规格无损合并');
    await capture('merge order');
    await page.click('.input-source-row button[title="向后移动"]');
    await capture('merge reordered');
    await selectOnly('missing');
    await capture('unreadable file');

    await page.fill(SEARCH, 'nothing has this name');
    await capture('no search result');
    await page.fill(SEARCH, '');
    await page.fill('.task-filter select', 'completed');
    await capture('filtered by status');
    await page.click('.task-row button[aria-label="移除任务"]');
    await capture('task removed', { keepToast: true });
    await page.click('.status-bar button', '撤销移除');
    await page.fill('.task-filter select', 'all');
    await page.click('.task-row button[aria-label="复制任务"]');
    await capture('task copied');

    await page.click('.feature-button', '转码压缩');
    const drag = await page.dragFiles([file(MEDIA.video)], '.task-table-shell');
    await page.waitForCount('.drag-overlay', 1);
    await capture('file over the queue');
    await drag.drop();
    await page.waitForCount('.task-row', 11);
    await capture('file added');
    await page.click('.queue-actions button', '清理已完成');
    await capture('completed tasks cleared');
  },
};
