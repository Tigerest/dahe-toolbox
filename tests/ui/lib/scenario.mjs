import assert from 'node:assert/strict';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inspect } from 'node:util';
import { App } from './app.mjs';

const SCENARIO_TIMEOUT_MS = 120_000;

const MAIN_PROCESS_FAILURE = /UnhandledPromiseRejection|Uncaught Exception|\[renderer\]/;

function rejectAfter(milliseconds) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The scenario did not finish within ${milliseconds / 1000} s`)), milliseconds);
  });
  return { expired, cancel: () => clearTimeout(timer) };
}

async function saveFailure(app, error, directory) {
  await writeFile(path.join(directory, 'failure.log'), `${inspect(error)}\n\nMain process:\n${app?.log ?? ''}`);
  if (!app) return;
  await writeFile(path.join(directory, 'failure-ui.txt'), await app.page.evaluate(() => document.body.innerText));
  await app.page.screenshot(path.join(directory, 'failure.png'));
}

/**
 * Runs one scenario in its own app, profile and copy of the media. The first failed
 * check ends the scenario, because later checks build on earlier ones. `report` is
 * called once per check.
 */
export async function runScenario({ scenario, build, media, directory, report }) {
  const files = path.join(directory, 'files');
  const profile = path.join(directory, 'profile');
  const file = (name) => path.join(files, name);
  const timeout = rejectAfter(SCENARIO_TIMEOUT_MS);
  let app;
  let step = 'Starting the app';

  const check = async (title, verify) => {
    const startedAt = Date.now();
    step = title;
    await verify();
    report({ title, milliseconds: Date.now() - startedAt });
  };

  const play = async () => {
    await mkdir(directory, { recursive: true });
    await cp(media, files, { recursive: true });
    app = await App.launch({ build, profile, workspace: scenario.workspace({ file }) });
    const screenshot = (name) => app.page.screenshot(path.join(directory, `${name}.png`));
    await scenario.run({ app, page: app.page, check, file, screenshot, engines: build.engines });
    await check('No errors in the page or the main process', () => {
      assert.deepEqual(app.page.errors, []);
      assert.doesNotMatch(app.log, MAIN_PROCESS_FAILURE);
    });
    await app.close();
  };

  try {
    await Promise.race([play(), timeout.expired]);
    await Promise.all([files, profile].map((folder) => rm(folder, { recursive: true, force: true, maxRetries: 10 })));
    return true;
  } catch (error) {
    report({ title: step, error, directory });
    await saveFailure(app, error, directory).catch(() => undefined);
    return false;
  } finally {
    timeout.cancel();
    app?.kill();
  }
}
