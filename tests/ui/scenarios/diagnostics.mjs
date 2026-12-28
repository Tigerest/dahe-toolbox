import assert from 'node:assert/strict';
import { run } from '../lib/processes.mjs';
import { createWorkspace } from '../lib/workspace.mjs';

const REFRESH = '.diagnostics-help button';

/** Encodes one frame. 720p, because some hardware encoders reject smaller ones. */
async function canEncode(ffmpeg, encoder) {
  const input = ['-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1'];
  try {
    await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...input, '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-']);
    return true;
  } catch {
    return false;
  }
}

export default {
  workspace: () => createWorkspace(),

  async run({ page, check, screenshot, engines }) {
    await check('The bundled engines are ready', async () => {
      const detected = await page.evaluate(() => window.desktopApi.detectEngines());
      for (const name of Object.keys(engines)) {
        const { state, source } = detected.find((engine) => engine.name === name);
        assert.deepEqual({ name, state, source }, { name, state: 'ready', source: 'bundled' });
      }
    });

    await check('NVENC is reported as available exactly when it can encode', async () => {
      const { hardware } = await page.evaluate(() => window.desktopApi.detectFfmpegCapabilities());
      for (const encoder of ['h264_nvenc', 'hevc_nvenc']) {
        assert.equal(hardware[encoder].available, await canEncode(engines.ffmpeg, encoder), encoder);
      }
    });

    await check('The diagnostics dialog takes the focus and shows encoder logs', async () => {
      await page.click('.title-settings');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '关闭核心检测');
      await screenshot('diagnostics');
      if (await page.exists('.hardware-details summary')) {
        await page.click('.hardware-details summary');
        assert((await page.text('.hardware-details[open] pre')).length > 10);
      }
    });

    await check('Detection can be repeated by hand', async () => {
      await page.click(REFRESH);
      await page.waitFor('the detection to finish', () => document.querySelector('.toast')?.textContent.includes('核心与硬件检测已更新'));
      assert(await page.exists(`${REFRESH}:enabled`));
    });

    await check('Escape closes the dialog', async () => {
      await page.press('Escape');
      await page.waitForCount('[role="dialog"]', 0);
    });
  },
};
