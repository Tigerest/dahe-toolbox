import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll } from 'vitest';

export interface Workspace {
  /** Absolute path of a file in the workspace. */
  file(name: string): string;
}

/** An empty temp folder that lives as long as the surrounding test suite. */
export function useWorkspace(): Workspace {
  let root = '';
  beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), 'dahe-integration-')); });
  afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  return { file: (name) => path.join(root, name) };
}
