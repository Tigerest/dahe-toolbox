import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProcessResult, runProcess } from '../process/runProcess';
import { createEngines } from './engines';

let root: string;

beforeEach(async () => { root = await mkdtemp(path.join(tmpdir(), 'dahe-engines-')); });
afterEach(() => rm(root, { recursive: true, force: true }));

const exited = (code: number | null, stdout = '', stderr = ''): ProcessResult => ({ code, stdout, stderr });

function fakeRun(result: ProcessResult) {
  return vi.fn<typeof runProcess>(async () => result);
}

async function bundle(folder: string, executable: string): Promise<string> {
  const directory = path.join(root, 'engines', folder);
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, executable);
  await writeFile(file, '');
  return file;
}

describe('createEngines', () => {
  it('prefers a bundled engine and reports the first line it prints', async () => {
    const ffmpeg = await bundle('ffmpeg', 'ffmpeg.exe');
    const run = fakeRun(exited(0, 'ffmpeg version 8\r\nbuilt with gcc'));
    const engines = createEngines([path.join(root, 'absent'), root], run);
    expect(await engines.detect('ffmpeg')).toEqual({ name: 'ffmpeg', state: 'ready', source: 'bundled', path: ffmpeg, version: 'ffmpeg version 8' });
    expect(run).toHaveBeenCalledWith(ffmpeg, ['-version'], expect.objectContaining({ timeoutMs: 4000 }));
  });

  it('looks for an engine on the system when none is bundled', async () => {
    const run = fakeRun(exited(0, '', 'mpv 0.40'));
    expect(await createEngines([root], run).detect('mpv')).toEqual({ name: 'mpv', state: 'ready', source: 'system', path: 'mpv', version: 'mpv 0.40' });
    expect(run).toHaveBeenCalledWith('mpv', ['--version'], expect.anything());
  });

  it('distinguishes a broken bundled engine from a missing one', async () => {
    const mkvmerge = await bundle('mkvtoolnix', 'mkvmerge.exe');
    const engines = createEngines([root], fakeRun(exited(3)));
    expect(await engines.detect('mkvmerge')).toEqual({ name: 'mkvmerge', state: 'error', source: 'bundled', path: mkvmerge, error: '退出码 3' });
    expect(await engines.detect('mkvextract')).toEqual({ name: 'mkvextract', state: 'missing', error: '退出码 3' });
    expect(await engines.pathOf('mkvmerge')).toBeUndefined();
  });

  it.each<[string, ProcessResult, string]>([
    ['a timeout', { ...exited(null), failure: 'timeout', error: '运行超时' }, '版本检测超时'],
    ['a failed start', { ...exited(null), failure: 'spawn', error: 'spawn mpv ENOENT' }, 'spawn mpv ENOENT'],
    ['an error message', exited(1, '', 'missing dll\nmore'), 'missing dll'],
    ['a killed process', exited(null), '退出码 unknown'],
  ])('explains %s', async (_case, result, error) => {
    expect((await createEngines([root], fakeRun(result)).detect('mpv')).error).toBe(error);
  });

  it('accepts an engine that prints nothing', async () => {
    expect((await createEngines([root], fakeRun(exited(0))).detect('mpv')).version).toBe('已检测到');
  });

  it('checks every engine once, whether it was found or not, until a refresh', async () => {
    const run = fakeRun(exited(1));
    const engines = createEngines([root], run);
    await Promise.all([engines.detectAll(), engines.detectAll()]);
    expect(run).toHaveBeenCalledTimes(6);
    await engines.detectAll(true);
    expect(run).toHaveBeenCalledTimes(12);
  });

  it('looks again for an engine whose check failed when a job needs it', async () => {
    const run = fakeRun(exited(0, 'v1'));
    run.mockResolvedValueOnce({ ...exited(null), failure: 'timeout', error: '运行超时' });
    const engines = createEngines([root], run);
    expect((await engines.detect('mpv')).state).toBe('missing');
    expect(await engines.pathOf('mpv')).toBe('mpv');
    expect(await engines.pathOf('mpv')).toBe('mpv');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('lists the engines in a fixed order and offers the working ones to the queue', async () => {
    const run = vi.fn<typeof runProcess>(async (command) => exited(command === 'mkvextract' ? 1 : 0, 'v1'));
    const engines = createEngines([root], run);
    expect((await engines.detectAll()).map((engine) => engine.name)).toEqual(['ffmpeg', 'ffprobe', 'mpv', 'mkvmerge', 'mkvextract', 'mkvpropedit']);
    expect(await engines.executionTools()).toEqual({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', mkvmerge: 'mkvmerge', mkvextract: undefined, mkvpropedit: 'mkvpropedit' });
  });
});
