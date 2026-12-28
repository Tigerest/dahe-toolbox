import { constants, copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Outcome } from '../../shared/ipc';
import { LIMITS } from '../../shared/limits';
import type { PersistedTaskState } from '../../shared/types';

const STATE_FILE = 'task-state.v1.json';
const UNREADABLE_STATE_NAME = 'task-state.v1.corrupt';
const STATE_VERSION = 1;
const MAX_STATE_BYTES = 8 * 1024 * 1024;
const READ_ATTEMPTS = 10;

export interface StateStore {
  load(): Promise<PersistedTaskState | null>;
  save(state: unknown): Promise<Outcome>;
  /** Resolves when every accepted save has been written. */
  settled(): Promise<void>;
}

/** Checks the envelope only. The renderer migrates and checks the individual tasks. */
function isPersistedState(value: unknown): value is PersistedTaskState {
  return typeof value === 'object' && value !== null
    && 'version' in value && value.version === STATE_VERSION
    && 'tasks' in value && Array.isArray(value.tasks) && value.tasks.length <= LIMITS.savedTasks;
}

function parseState(content: string): PersistedTaskState | null {
  try {
    const value: unknown = JSON.parse(content);
    return isPersistedState(value) ? value : null;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hasCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException).code === code;
}

/** Copies a file that could not be loaded. Earlier copies stay, because the tasks may be in one of them. */
async function keepCopy(statePath: string): Promise<void> {
  for (let number = 1; ; number++) {
    const name = `${UNREADABLE_STATE_NAME}${number > 1 ? `-${number}` : ''}.json`;
    try {
      await copyFile(statePath, path.join(path.dirname(statePath), name), constants.COPYFILE_EXCL);
      return;
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return;
      if (!hasCode(error, 'EEXIST')) throw error;
    }
  }
}

/** Undefined when the file does not exist. Another program, such as a backup, can lock it for a moment. */
async function readPatiently(filePath: string, retryDelay: number): Promise<string | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await readFile(filePath, 'utf8');
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return undefined;
      if (attempt === READ_ATTEMPTS) throw error;
      await delay(retryDelay);
    }
  }
}

/** Writes beside the target first, so a crash never leaves half a file. */
async function replaceFile(target: string, content: string): Promise<Outcome> {
  const temporary = `${target}.tmp`;
  try {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(temporary, content, 'utf8');
    try {
      await rename(temporary, target);
    } catch {
      // Another program, such as a virus scanner, can hold the target open and block the rename.
      await copyFile(temporary, target);
      await unlink(temporary).catch(() => undefined);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export function createStateStore(directory: string, retryDelay = 200): StateStore {
  const statePath = path.join(directory, STATE_FILE);
  /** Set while the file holds something the app could not load. A copy is then the only way back to its tasks. */
  let holdsUnloadedState = false;
  let lastWrite: Promise<unknown> = Promise.resolve();
  let newestContent = '';
  let waitingWrite: Promise<Outcome> | undefined;

  const keepUnloadedState = async () => {
    if (!holdsUnloadedState) return;
    await keepCopy(statePath);
    holdsUnloadedState = false;
  };

  const replaceState = async (): Promise<Outcome> => {
    try {
      await keepUnloadedState();
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    return replaceFile(statePath, newestContent);
  };

  /** All saves that arrive while a write is running share the next one, which stores the newest state. */
  const write = (content: string): Promise<Outcome> => {
    newestContent = content;
    if (!waitingWrite) {
      waitingWrite = lastWrite.then(() => {
        waitingWrite = undefined;
        return replaceState();
      });
      lastWrite = waitingWrite;
    }
    return waitingWrite;
  };

  return {
    load: async () => {
      await lastWrite;
      holdsUnloadedState = true;
      const content = await readPatiently(statePath, retryDelay);
      const state = content === undefined ? null : parseState(content);
      holdsUnloadedState = content !== undefined && state === null;
      return state;
    },
    save: async (state) => {
      if (!isPersistedState(state)) return { ok: false, error: '状态数据结构无效' };
      const content = JSON.stringify(state);
      if (Buffer.byteLength(content, 'utf8') > MAX_STATE_BYTES) return { ok: false, error: '状态数据超过大小限制' };
      return write(content);
    },
    settled: async () => { await lastWrite; },
  };
}
