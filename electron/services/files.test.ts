import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { existingFiles, fileProblem } from './files';

let folder: string;
let clip: string;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'dahe-files-'));
  clip = path.join(folder, 'clip.mkv');
  await writeFile(clip, '');
});
afterAll(() => rm(folder, { recursive: true, force: true }));

it('keeps the paths that exist, in order', async () => {
  const other = path.join(folder, 'missing.mkv');
  const belowFile = path.join(clip, 'child.mkv');
  expect(await existingFiles([other, folder, belowFile, clip])).toEqual([folder, clip]);
});

it('fails when a path cannot be checked', async () => {
  await expect(existingFiles([clip, `${folder}\0.mkv`])).rejects.toThrow();
});

it('explains what is wrong with a path', async () => {
  const messages = { notAFile: 'folder', unreadable: 'gone' };
  expect(await fileProblem(clip, messages)).toBeUndefined();
  expect(await fileProblem(folder, messages)).toBe('folder');
  expect(await fileProblem(path.join(folder, 'missing.mkv'), messages)).toBe('gone');
});
