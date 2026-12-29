import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promises as originalFs } from 'original-fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeAbandonedCopies } from './portableCopies';

// Exists only in Electron. tests/integration/portableCopies.test.ts runs the clean-up there.
vi.mock('original-fs', () => import('node:fs'));

const PROGRAM = '大河工具箱.exe';
let temporary: string;

beforeEach(async () => { temporary = await mkdtemp(path.join(tmpdir(), 'portable-test-')); });
afterEach(async () => {
  vi.useRealTimers();
  await rm(temporary, { recursive: true, force: true });
});

async function unpack(folder: string, program = PROGRAM): Promise<string> {
  const file = path.join(temporary, folder, 'app', program);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, '');
  return file;
}

const inTwoDays = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 48 * 60 * 60 * 1000 });

it('removes old copies of this program and nothing else', async () => {
  const running = await unpack('nsa1B2.tmp');
  await unpack('nsc3D4.tmp');
  await unpack('nse5F6.tmp', 'Other Program.exe');
  await unpack('something else');
  await mkdir(path.join(temporary, 'nsg7H8.tmp'));
  // A clean-up that was interrupted before.
  await mkdir(path.join(temporary, 'nsi9J0.tmp.abandoned', 'app'), { recursive: true });
  inTwoDays();
  await removeAbandonedCopies(running);
  expect(await readdir(temporary)).toEqual(['nsa1B2.tmp', 'nse5F6.tmp', 'nsg7H8.tmp', 'something else']);
});

it('leaves copies from the last day, whose launcher may still be unpacking', async () => {
  const running = await unpack('nsa1B2.tmp');
  await unpack('nsc3D4.tmp');
  await removeAbandonedCopies(running);
  expect(await readdir(temporary)).toHaveLength(2);
});

it('does nothing for an installed program', async () => {
  await unpack('nsc3D4.tmp');
  inTwoDays();
  await removeAbandonedCopies(path.join(temporary, PROGRAM));
  expect(await readdir(temporary)).toEqual(['nsc3D4.tmp']);
});

it('goes on when one copy cannot be removed', async () => {
  const running = await unpack('nsa1B2.tmp');
  await unpack('nsc3D4.tmp.abandoned');
  await unpack('nse5F6.tmp.abandoned');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(originalFs, 'rm').mockRejectedValueOnce(new Error('EBUSY'));
  await removeAbandonedCopies(running);
  expect(await readdir(temporary)).toEqual(['nsa1B2.tmp', 'nsc3D4.tmp.abandoned']);
});

describe('portableProgram', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it.each([
    ['C:\\Temp\\nsa1B2.tmp\\app\\大河工具箱.exe', 'D:\\Portable.exe'],
    ['C:\\Programs\\Dahe Toolbox\\大河工具箱.exe', undefined],
  ])('for %s is %s', async (running, expected) => {
    vi.stubEnv('PORTABLE_EXECUTABLE_FILE', 'D:\\Portable.exe');
    vi.spyOn(process, 'execPath', 'get').mockReturnValue(running);
    vi.resetModules();
    expect((await import('./portableCopies')).portableProgram).toBe(expected);
  });
});
