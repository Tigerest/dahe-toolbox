import { cp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { App } from '../lib/app.mjs';
import { captureState } from './capture.mjs';
import { forceInteraction, INTERACTIONS } from './interaction.mjs';
import { normaliseDocument, normaliseWorkspace } from './normalise.mjs';
import { describeOutputs } from './outputs.mjs';

/** High enough to show most editors without scrolling. */
const VIEWPORT = [1440, 1300];

/**
 * Without these switches the same page is drawn with slightly different pixels from run
 * to run: graphics cards round differently, and the smoothing of text and edges depends
 * on what was on screen before and on the scale of the monitor.
 */
const REPEATABLE_DRAWING = ['--disable-gpu', '--force-device-scale-factor=1', '--disable-lcd-text', '--disable-partial-raster'];

/**
 * Plays a lane in one build. A lane that fails still returns the states it reached,
 * together with the error.
 */
export async function runLane({ lane, build, media, directory }) {
  const files = path.join(directory, 'files');
  const profile = path.join(directory, 'profile');
  const file = (name) => path.join(files, name);
  const { volatileProgress = false } = lane;
  const startedAt = Date.now();
  const states = [];
  let app;

  const capture = async (name, options) => {
    const { document, picture, workspace, window } = await captureState(app, { ...options, volatileProgress });
    states.push({
      name: `${lane.name}: ${name}`,
      document: normaliseDocument(document),
      picture,
      data: { workspace: normaliseWorkspace(workspace, { startedAt, volatileProgress }), window },
    });
  };

  const captureWithInteraction = async (name) => {
    for (const [interaction, pseudoClasses] of Object.entries(INTERACTIONS)) {
      const release = await forceInteraction(app.page, pseudoClasses);
      await capture(`${name}, ${interaction}`);
      await release();
    }
  };

  try {
    await cp(media, files, { recursive: true });
    app = await App.launch({ build, flags: REPEATABLE_DRAWING, profile, workspace: lane.workspace({ file }) });
    await app.page.setViewport(...VIEWPORT);
    await lane.play({ app, page: app.page, file, capture, captureWithInteraction });
    const { errors } = app.page;
    await app.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 10 });
    return { states, errors, outputs: await describeOutputs(files, await readdir(media), build.engines) };
  } catch (error) {
    await app?.page.screenshot(path.join(directory, 'stopped.png')).catch(() => undefined);
    return { states, failure: `after “${states.at(-1)?.name ?? 'nothing'}”: ${error.message}` };
  } finally {
    app?.kill();
  }
}
