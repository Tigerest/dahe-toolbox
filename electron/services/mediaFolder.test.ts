import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { collectMediaFiles } from './mediaFolder';

let root: string;

beforeEach(async () => { root = await mkdtemp(path.join(tmpdir(), 'dahe-folder-')); });
afterEach(() => rm(root, { recursive: true, force: true }));

async function addFiles(...names: string[]): Promise<void> {
  for (const name of names) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), '');
  }
}

const found = async () => (await collectMediaFiles(root)).map((file) => path.relative(root, file).replaceAll('\\', '/'));

it('finds media in natural order, nearest folders first', async () => {
  await addFiles('第10集.mkv', '第2集.MKV', 'notes.docx', '.mp4', 'a/deep/last.srt', 'a/one.mp4', 'b/two.flac');
  expect(await found()).toEqual(['第2集.MKV', '第10集.mkv', 'a/one.mp4', 'b/two.flac', 'a/deep/last.srt']);
});

it('leaves out the unfinished files of a running export', async () => {
  await addFiles('clip.mkv', '.dahe-a1B2c3/clip.mkv');
  expect(await found()).toEqual(['clip.mkv']);
});

it('does not follow links to other folders', async () => {
  await addFiles('library/clip.mkv');
  await symlink(path.join(root, 'library'), path.join(root, 'linked'), 'junction');
  expect(await found()).toEqual(['library/clip.mkv']);
});

it('returns nothing for a folder that cannot be read', async () => {
  expect(await collectMediaFiles(path.join(root, 'gone'))).toEqual([]);
});
