import { MEDIA } from '../../lib/media.mjs';
import { createTask, createWorkspace } from '../../lib/workspace.mjs';

const SEARCH = '.task-search input';

export const executionLane = {
  name: 'execution',
  volatileProgress: true,
  workspace: ({ file }) => {
    const video = [file(MEDIA.video)];
    return createWorkspace([
      // Runs for minutes and rarely reports progress, so the page can be recorded between two reports.
      createTask('transcode', 'slow', video, { parameters: { customInputArgs: '-re -stream_loop 20 -stats_period 30' } }),
      createTask('transcode', 'encoded', video, {
        parameters: { videoCodec: 'libx264', audioCodec: 'aac', audioBitrate: '96k', encoderPreset: 'ultrafast', resolution: '720:-2', trimEnd: '00:00:02' },
      }),
      createTask('transcode', 'impossible', video, { parameters: { customOutputArgs: '-no_such_option' } }),
      createTask('audio', 'sound', video, {
        outputPath: file('sound.flac'),
        parameters: { outputFormat: 'flac', videoCodec: 'disable', audioCodec: 'flac', subtitleMode: 'disable' },
      }),
    ]);
  },
  async play({ app, page, capture, captureWithInteraction, file }) {
    const startOnly = async (text) => {
      await page.fill(SEARCH, text);
      await page.waitForCount('.task-row', 1);
      await page.click('.task-row');
      await page.click('.queue-actions button', '开始所选');
    };

    await startOnly('slow');
    await page.waitForCount('.status-running', 1);
    await capture('running');
    await captureWithInteraction('running');
    await page.waitForCount('.status-running', 1);
    await page.click('.current-cancel');
    await app.waitForStatus('cancelled', 'slow');
    await capture('cancelled');
    await startOnly('encoded');
    await app.waitForStatus('completed', 'encoded');
    await capture('completed');
    await page.click('.row-reset-button');
    await app.waitForStatus('queued', 'encoded');
    await capture('reset');
    await startOnly('impossible');
    await app.waitForStatus('failed', 'impossible');
    await capture('failed');
    await startOnly('sound');
    await app.waitForStatus('completed', 'sound');

    await page.click('.feature-button', '轨道提取');
    await page.dropFiles([file(MEDIA.video)], '.task-table-shell');
    await page.waitForCount('.track-row', 4);
    await capture('extraction');
    await page.click('.track-bulk-actions button', '仅选字幕');
    await page.click('.tabs-scroll button', '高级');
    await capture('extraction command');
    await page.click('.queue-actions button', '开始所选');
    await page.waitForCount('.task-row.is-selected .status-completed', 1);
    await capture('extracted');
  },
};
