import { UnrecoverableError } from './wait.mjs';

const COMMAND_TIMEOUT_MS = 60_000;

class ConnectionClosedError extends UnrecoverableError {
  constructor() {
    super('The app closed its DevTools connection; it probably crashed or was stopped');
  }
}

/** One Chrome DevTools Protocol session over Node's built-in WebSocket. */
export class DevTools {
  #socket;
  #nextId = 0;
  #pending = new Map();
  #listeners = new Map();

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error(`Cannot connect to ${url}`)), { once: true });
    });
    return new DevTools(socket);
  }

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => this.#receive(JSON.parse(event.data)));
    socket.addEventListener('close', () => {
      for (const { reject } of this.#pending.values()) reject(new ConnectionClosedError());
      this.#pending.clear();
    });
  }

  send(method, params = {}) {
    if (this.#socket.readyState !== WebSocket.OPEN) return Promise.reject(new ConnectionClosedError());
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} did not answer within ${COMMAND_TIMEOUT_MS / 1000} s`));
      }, COMMAND_TIMEOUT_MS);
      const settle = (callback) => (value) => {
        clearTimeout(timer);
        callback(value);
      };
      this.#pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(event, listener) {
    this.#listeners.set(event, [...(this.#listeners.get(event) ?? []), listener]);
  }

  next(event) {
    return new Promise((resolve) => {
      const listener = (params) => {
        this.#listeners.set(event, this.#listeners.get(event).filter((item) => item !== listener));
        resolve(params);
      };
      this.on(event, listener);
    });
  }

  close() {
    this.#socket.close();
  }

  #receive({ id, method, params, result, error }) {
    if (method) {
      for (const listener of this.#listeners.get(method) ?? []) listener(params);
      return;
    }
    const request = this.#pending.get(id);
    this.#pending.delete(id);
    if (error) request?.reject(new Error(error.message));
    else request?.resolve(result);
  }
}
