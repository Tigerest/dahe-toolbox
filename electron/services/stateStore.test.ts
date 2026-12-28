import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStateStore } from './stateStore';

let root: string;
let folder: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'dahe-state-'));
  folder = path.join(root, 'profile');
});
afterEach(() => rm(root, { recursive: true, force: true }));

const stateNamed = (outputDirectory: string) => ({
  version: 1, tasks: [], selectedFeatureId: null, selectedPresetByFeature: {}, draftsByFeature: {}, outputDirectory,
});
const stateFile = () => path.join(folder, 'task-state.v1.json');
const keptCopy = () => path.join(folder, 'task-state.v1.corrupt.json');

describe('createStateStore', () => {
  it('starts empty, creates its folder and reads back what it saved', async () => {
    const store = createStateStore(folder);
    expect(await store.load()).toBeNull();
    expect(await store.save(stateNamed('D:\\输出'))).toEqual({ ok: true });
    expect(await createStateStore(folder).load()).toEqual(stateNamed('D:\\输出'));
    expect(await readdir(folder)).toEqual(['task-state.v1.json']);
  });

  it('reads a file that another program locked for a moment', async () => {
    await mkdir(stateFile(), { recursive: true });
    const loading = createStateStore(folder, 20).load();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await rm(stateFile(), { recursive: true });
    await writeFile(stateFile(), JSON.stringify(stateNamed('kept')));
    expect(await loading).toEqual(stateNamed('kept'));
  });

  it('does not replace a file it could not read until a copy exists', async () => {
    await mkdir(stateFile(), { recursive: true });
    const store = createStateStore(folder, 0);
    await expect(store.load()).rejects.toThrow('EISDIR');
    expect(await store.save(stateNamed('new'))).toMatchObject({ ok: false });
    await rm(stateFile(), { recursive: true });
    await writeFile(stateFile(), JSON.stringify(stateNamed('earlier tasks')));
    expect(await store.save(stateNamed('new'))).toEqual({ ok: true });
    expect(JSON.parse(await readFile(keptCopy(), 'utf8'))).toEqual(stateNamed('earlier tasks'));
    expect(await store.load()).toEqual(stateNamed('new'));
  });

  it('never replaces an earlier copy', async () => {
    await mkdir(folder);
    for (const content of ['first damage', 'second damage']) {
      await writeFile(stateFile(), content);
      const store = createStateStore(folder);
      expect(await store.load()).toBeNull();
      expect(await store.save(stateNamed('new'))).toEqual({ ok: true });
    }
    expect(await readFile(keptCopy(), 'utf8')).toBe('first damage');
    expect(await readFile(path.join(folder, 'task-state.v1.corrupt-2.json'), 'utf8')).toBe('second damage');
  });

  it('writes the newest of many overlapping saves and answers every caller', async () => {
    const store = createStateStore(folder);
    const results = await Promise.all(Array.from({ length: 50 }, (_, index) => store.save(stateNamed(`save ${index}`))));
    expect(results).toHaveLength(50);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await store.load()).toEqual(stateNamed('save 49'));
    expect(await readdir(folder)).toEqual(['task-state.v1.json']);
  });

  it('settles only after a pending save was written', async () => {
    const store = createStateStore(folder);
    void store.save(stateNamed('first'));
    await new Promise((resolve) => setImmediate(resolve));
    void store.save(stateNamed('last'));
    await store.settled();
    expect(JSON.parse(await readFile(stateFile(), 'utf8'))).toEqual(stateNamed('last'));
  });

  it('reports a failed write to the callers it concerns and recovers afterwards', async () => {
    await writeFile(folder, 'a file where the folder should be');
    const store = createStateStore(folder);
    const failed = await Promise.all([store.save(stateNamed('a')), store.save(stateNamed('b'))]);
    expect(failed.map((result) => result.ok)).toEqual([false, false]);
    await rm(folder);
    expect(await store.save(stateNamed('c'))).toEqual({ ok: true });
    expect(await store.load()).toEqual(stateNamed('c'));
  });

  it.each<[string, unknown, string]>([
    ['is not an object', 'state', '状态数据结构无效'],
    ['has another version', { ...stateNamed(''), version: 2 }, '状态数据结构无效'],
    ['has no task list', { version: 1 }, '状态数据结构无效'],
    ['has too many tasks', { ...stateNamed(''), tasks: Array.from({ length: 10_001 }, () => 0) }, '状态数据结构无效'],
    ['is too large', stateNamed('大'.repeat(3 * 1024 * 1024)), '状态数据超过大小限制'],
  ])('refuses a state that %s and keeps the stored one', async (_reason, state, error) => {
    const store = createStateStore(folder);
    await store.save(stateNamed('kept'));
    expect(await store.save(state)).toEqual({ ok: false, error });
    expect(await store.load()).toEqual(stateNamed('kept'));
  });

  it.each([
    ['cut off', '{"version":1,"tasks":[{"id":"a"'],
    ['from another version', '{"version":2,"tasks":[]}'],
  ])('keeps a copy of a file that is %s before a save can replace it', async (_reason, content) => {
    await mkdir(folder);
    await writeFile(stateFile(), content);
    const store = createStateStore(folder);
    expect(await store.load()).toBeNull();
    await store.save(stateNamed('new'));
    expect(await readFile(keptCopy(), 'utf8')).toBe(content);
    expect(await store.load()).toEqual(stateNamed('new'));
  });
});
