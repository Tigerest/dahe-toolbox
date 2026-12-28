import { writeFile } from 'node:fs/promises';
import { DevTools } from './devtools.mjs';
import { waitUntil } from './wait.mjs';

const KEY_CODES = { Escape: 27, ArrowUp: 38 };

/** Drives one page: reading it, clicking, typing, dragging and taking screenshots. */
export class Page {
  /** Uncaught exceptions and `console.error` calls, in the order they happened. */
  errors = [];
  #devtools;

  static async connect(url) {
    const page = new Page(await DevTools.connect(url));
    await page.#prepare();
    return page;
  }

  constructor(devtools) {
    this.#devtools = devtools;
  }

  async #prepare() {
    this.#devtools.on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
      this.errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
    });
    this.#devtools.on('Runtime.consoleAPICalled', ({ type, args }) => {
      if (type === 'error') this.errors.push(args.map((argument) => argument.value ?? argument.description).join(' '));
    });
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    // Animation frames would stop while other windows cover the app.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  send(method, params) {
    return this.#devtools.send(method, params);
  }

  /** Runs a function inside the page. It cannot use variables from the test: pass them as arguments. */
  async evaluate(pageFunction, ...args) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression: `(${pageFunction})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  waitFor(description, pageFunction, ...args) {
    return waitUntil(description, () => this.evaluate(pageFunction, ...args));
  }

  count(selector) {
    return this.evaluate((query) => document.querySelectorAll(query).length, selector);
  }

  waitForCount(selector, expected) {
    return this.waitFor(
      `${expected} × ${selector}`,
      (query, count) => document.querySelectorAll(query).length === count,
      selector,
      expected,
    );
  }

  exists(selector) {
    return this.evaluate((query) => document.querySelector(query) !== null, selector);
  }

  text(selector) {
    return this.evaluate((query) => document.querySelector(query).textContent, selector);
  }

  value(selector) {
    return this.evaluate((query) => document.querySelector(query).value, selector);
  }

  bounds(selector) {
    return this.evaluate((query) => document.querySelector(query).getBoundingClientRect().toJSON(), selector);
  }

  /** Clicks the first match, or the first one containing `text`, as soon as it is enabled. */
  async click(selector, text = '') {
    await this.waitFor(
      `an enabled ${selector}${text && ` containing “${text}”`}`,
      (query, content) => {
        const element = [...document.querySelectorAll(query)].find((item) => item.textContent.includes(content));
        if (!element || element.disabled) return false;
        element.click();
        return true;
      },
      selector,
      text,
    );
  }

  /** Changes an input or select the way React expects it: through the native setter and an event. */
  async fill(selector, value) {
    await this.waitFor(
      `an enabled ${selector}`,
      (query, content) => {
        const element = document.querySelector(query);
        if (!element || element.matches(':disabled')) return false;
        const isSelect = element instanceof HTMLSelectElement;
        const prototype = isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, content);
        element.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }));
        return true;
      },
      selector,
      value,
    );
  }

  async press(key) {
    const event = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key] };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  async dragBy(selector, { x = 0, y = 0 }) {
    const box = await this.#scrollTo(selector);
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const end = { x: start.x + x, y: start.y + y };
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, button: 'left', buttons: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left', buttons: 0, clickCount: 1 });
  }

  /** Holds files over an element, like a drag from Explorer. Call `drop` on the result to release them. */
  async dragFiles(files, selector) {
    const box = await this.#scrollTo(selector);
    const event = { x: box.x + 100, y: box.y + 20, data: { items: [], files, dragOperationsMask: 1 } };
    await this.send('Input.dispatchDragEvent', { type: 'dragEnter', ...event });
    await this.send('Input.dispatchDragEvent', { type: 'dragOver', ...event });
    return { drop: () => this.send('Input.dispatchDragEvent', { type: 'drop', ...event }) };
  }

  async dropFiles(files, selector) {
    const drag = await this.dragFiles(files, selector);
    await drag.drop();
  }

  async reload() {
    const loaded = this.#devtools.next('Page.loadEventFired');
    await this.send('Page.reload');
    await loaded;
  }

  setViewport(width, height) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  resetViewport() {
    return this.send('Emulation.clearDeviceMetricsOverride');
  }

  /** Resolves once pending renders and their layout effects are on screen. */
  nextFrame() {
    return this.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
  }

  /** Jumps to the end of all animations; endless ones stop at their first frame. */
  async finishAnimations() {
    let finished;
    do {
      finished = await this.evaluate(() => {
        const running = document.getAnimations().filter((animation) => animation.playState === 'running');
        for (const animation of running) {
          if (animation.effect.getComputedTiming().endTime === Infinity) {
            animation.pause();
            animation.currentTime = 0;
          } else {
            animation.finish();
          }
        }
        return running.length;
      });
      // The end of one animation can start another.
      await this.nextFrame();
    } while (finished);
  }

  /** PNG bytes of the visible page. */
  async capture() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }

  async screenshot(file) {
    await this.nextFrame();
    await this.finishAnimations();
    await writeFile(file, await this.capture());
  }

  disconnect() {
    this.#devtools.close();
  }

  #scrollTo(selector) {
    return this.evaluate((query) => {
      const element = document.querySelector(query);
      element.scrollIntoView({ block: 'center' });
      return element.getBoundingClientRect().toJSON();
    }, selector);
  }
}
