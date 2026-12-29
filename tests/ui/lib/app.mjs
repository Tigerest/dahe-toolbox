import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { findFreePort } from './freePort.mjs';
import { Page } from './page.mjs';
import { stopTree, stopWithTestRun } from './processes.mjs';
import { UnrecoverableError, waitUntil } from './wait.mjs';

/** Electron reports this on stderr and then waits for someone to close an error dialog. */
const LOAD_FAILURE = 'App threw an error during load';

const START_TIMEOUT_MS = 20_000;
/** A portable executable unpacks itself first. */
const PACKAGED_START_TIMEOUT_MS = 60_000;
const CLOSE_TIMEOUT_MS = 5_000;

const WINDOW_READ_INTERVAL_MS = 50;
const WINDOW_SETTLED_READS = 5;

const STATE_FILE = 'task-state.v1.json';
const WINDOW_TITLE = '大河工具箱';

function appEnvironment() {
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  delete environment.VITE_DEV_SERVER_URL;
  return environment;
}

/**
 * The title shows that the real page has loaded. Attaching to the blank page before it
 * makes Electron run the preload script too early and report errors.
 */
async function findPageUrl(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  return targets.find((target) => target.type === 'page' && target.title === WINDOW_TITLE)?.webSocketDebuggerUrl;
}

/** A running copy of the app with its own profile. */
export class App {
  #process;
  #start;
  #log = [];

  /** Starts a build with a saved workspace and resolves when the app has loaded it. `flags` are Chromium switches. */
  static async launch({ build, profile, workspace, flags = [] }) {
    await mkdir(profile, { recursive: true });
    await writeFile(path.join(profile, STATE_FILE), JSON.stringify(workspace));
    const port = await findFreePort();
    const start = (...switches) => {
      const child = spawn(build.command, [...build.args, `--user-data-dir=${profile}`, ...switches, ...flags], {
        // Keeps the window off the desktop, so a test run does not disturb whoever is using the computer.
        windowsHide: true,
        env: appEnvironment(),
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      stopWithTestRun(child);
      return child;
    };
    const child = start(`--remote-debugging-port=${port}`);
    const app = new App(child, start);
    try {
      const url = await waitUntil('the app window', () => {
        if (child.exitCode !== null) throw new UnrecoverableError(`The app exited with ${child.exitCode}\n${app.log}`);
        if (app.log.includes(LOAD_FAILURE)) throw new UnrecoverableError(app.log);
        return findPageUrl(port);
      }, build.isPackaged ? PACKAGED_START_TIMEOUT_MS : START_TIMEOUT_MS);
      app.page = await Page.connect(url);
      await app.waitUntilReady();
      return app;
    } catch (error) {
      app.kill();
      throw error;
    }
  }

  constructor(child, start) {
    this.#process = child;
    this.#start = start;
    child.stderr.on('data', (chunk) => this.#log.push(chunk));
  }

  /** Everything the main process wrote to stderr. */
  get log() {
    return Buffer.concat(this.#log).toString('utf8');
  }

  /** Tasks can start, and stop changing by themselves, once the workspace is loaded and the engines are detected. */
  async waitUntilReady() {
    await this.waitForAutosave();
    await this.page.waitFor(
      'the engines to be detected',
      () => document.querySelector('.engine-summary') && !document.querySelector('.engine-summary [title="检测中"]'),
    );
  }

  waitForAutosave() {
    return this.page.waitFor(
      'the workspace to be saved',
      () => document.querySelector('.status-bar')?.textContent.includes('工作区已自动保存'),
    );
  }

  /** The workspace as saved after the latest change. */
  async savedWorkspace() {
    await this.page.nextFrame();
    await this.waitForAutosave();
    return this.page.evaluate(() => window.desktopApi.loadTaskState());
  }

  async savedTask(id) {
    return (await this.savedWorkspace()).tasks.find((task) => task.id === id);
  }

  waitForStatus(status, ...ids) {
    return this.page.waitFor(
      `${ids.join(', ')} to be ${status}`,
      async (expected, taskIds) => {
        const { tasks } = await window.desktopApi.loadTaskState();
        return taskIds.every((id) => tasks.find((task) => task.id === id)?.status === expected);
      },
      status,
      ids,
    );
  }

  /** Reads a media file through the app. Fails when the app cannot read it. */
  async inspect(filePath) {
    const result = await this.page.evaluate((target) => window.desktopApi.inspectMedia(target), filePath);
    if (!result.ok) throw new Error(`${filePath}: ${result.error}`);
    return result.info;
  }

  /**
   * Position and size of the window once it has stopped moving. The app starts to
   * resize it shortly after its content changed, and does so step by step.
   */
  async settledWindow() {
    const read = () => this.page.evaluate(() => ({ x: screenX, y: screenY, width: outerWidth, height: outerHeight }));
    let bounds = await read();
    for (let unchanged = 0; unchanged < WINDOW_SETTLED_READS;) {
      await delay(WINDOW_READ_INTERVAL_MS);
      const current = await read();
      unchanged = isDeepStrictEqual(current, bounds) ? unchanged + 1 : 0;
      bounds = current;
    }
    return bounds;
  }

  async reload() {
    await this.savedWorkspace();
    await this.page.reload();
    await this.waitUntilReady();
  }

  /** Starts the program once more with the same profile and resolves with the exit code of that second process. */
  startAgain() {
    return new Promise((resolve, reject) => {
      const child = this.#start();
      const timer = setTimeout(() => {
        stopTree(child);
        reject(new Error('The second start did not end'));
      }, PACKAGED_START_TIMEOUT_MS);
      child.once('exit', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
  }

  async close() {
    this.page.send('Page.close').catch(() => undefined);
    const exited = new Promise((resolve) => { this.#process.once('exit', resolve); });
    if (this.#process.exitCode === null) await Promise.race([exited, delay(CLOSE_TIMEOUT_MS, undefined, { ref: false })]);
    this.kill();
  }

  kill() {
    this.page?.disconnect();
    stopTree(this.#process);
  }
}
