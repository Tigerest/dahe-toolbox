import { mkdtemp, open, readdir, rename, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { appendToBaseName, withCompanionFiles } from '../../shared/paths';
import { errorCode, exists } from './fileAccess';

/** Tells where to write an output. This differs from its final path while the earlier file is still needed. */
export type Locate = (outputPath: string) => string;

/** Short, because it adds to the length of the path. Media servers skip folders that begin with a dot. */
export const STAGING_PREFIX = '.dahe-';

/** Another program, such as a virus scanner, can hold a file for a moment. */
const MOVE_ATTEMPTS = 10;
const RETRY_DELAY_MS = 200;

/** Longest path that MKVToolNix can open while long paths are off in Windows, which is the default. */
const MAX_PLAIN_PATH = 259;

/** The export is finished, but its files are not where the task wanted them. */
export class NotReplacedError extends Error {}

interface Replacement {
  from: string;
  to: string;
  aside: string;
}

/** Finds out before a long export whether the file can be replaced afterwards. Players that let others write pass this check. */
async function assertReplaceable(filePath: string): Promise<void> {
  let isFile: boolean;
  try {
    const file = await open(filePath, 'r+');
    try {
      isFile = (await file.stat()).isFile();
    } finally {
      await file.close();
    }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return;
    throw new Error(`无法替换“${filePath}”，它可能是只读文件，或正被其它程序使用（${errorCode(error)}）`);
  }
  if (!isFile) throw new Error(`无法替换“${filePath}”，它不是文件`);
}

function stagedPath(staging: string, outputPath: string): string {
  const staged = path.join(staging, path.basename(outputPath));
  return staged.length > MAX_PLAIN_PATH ? path.toNamespacedPath(staged) : staged;
}

function move(from: string, to: string): Promise<boolean> {
  return rename(from, to).then(() => true, () => false);
}

async function repeatUntilDone(action: () => Promise<boolean>): Promise<boolean> {
  for (let attempt = 1; attempt < MOVE_ATTEMPTS; attempt++) {
    if (await action()) return true;
    await delay(RETRY_DELAY_MS);
  }
  return action();
}

/**
 * Replaces all of the files or, when one of them cannot be replaced, none. Windows does not replace a file
 * that is open elsewhere, but often lets it be renamed. The earlier file must not wait in the staging folder:
 * on a network drive it stays until the other program closes it.
 */
async function swap(files: Replacement[]): Promise<boolean> {
  const placed: Replacement[] = [];
  const undo = async () => {
    for (const { from, to } of placed) await repeatUntilDone(() => move(to, from));
    for (const { to, aside } of files) {
      if (await exists(aside) && !await exists(to)) await repeatUntilDone(() => move(aside, to));
    }
    return false;
  };
  // An earlier attempt can have left a new file in its place, because another program kept it from being taken back.
  for (const file of files) if (!await exists(file.from)) placed.unshift(file);
  const waiting = files.filter((file) => !placed.includes(file));
  // Renaming a file to itself changes nothing, but fails while it is in use. The earlier files stay untouched then.
  for (const { from } of waiting) if (!await move(from, from)) return undo();
  // All earlier files go first, so one that is in use is noticed before a new file has left the staging folder.
  for (const { to, aside } of waiting) {
    if (await exists(to) && (await exists(aside) || !await move(to, aside))) return undo();
  }
  for (const file of waiting) {
    if (!await move(file.from, file.to)) return undo();
    placed.unshift(file);
  }
  return true;
}

async function unusedSuffix(paths: string[]): Promise<string> {
  for (let number = 1; ; number++) {
    const suffix = `_new${number > 1 ? number : ''}`;
    const taken = await Promise.all(paths.map((filePath) => exists(appendToBaseName(filePath, suffix))));
    if (!taken.includes(true)) return suffix;
  }
}

const quote = (paths: string[]): string => paths.map((filePath) => `“${filePath}”`).join('和');

/** Puts finished files in their place. When that fails, they are kept under another name and the message tells where. */
async function moveIntoPlace(files: Replacement[]): Promise<string | undefined> {
  const [first, ...others] = files;
  // Windows can replace a single file in one step, so that there is no moment without it.
  if (await repeatUntilDone(async () => (!others.length && await move(first.from, first.to)) || swap(files))) {
    // Node only repeats a failed removal when `recursive` is set.
    await Promise.all(files.map(({ aside }) => rm(aside, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined)));
    return undefined;
  }
  const targets = files.map(({ to }) => to);
  const suffix = await unusedSuffix(targets);
  const kept = await Promise.all(files.map(async ({ from, to }) => {
    if (!await exists(from)) return to;
    const other = appendToBaseName(to, suffix);
    return await move(from, other) ? other : from;
  }));
  const present = await Promise.all(files.map(({ aside }) => exists(aside)));
  const displaced = files.filter((_file, index) => present[index]).map(({ aside }) => aside);
  const earlier = displaced.length ? `。原来的文件没能改回原名，保存在${quote(displaced)}` : '';
  return `无法替换${quote(targets)}，可能正被其它程序使用。新文件已经导出完成，保存在${quote(kept)}${earlier}`;
}

/** The two files of a VobSub subtitle only fit each other, so they are replaced together. All others stand alone. */
function groupedNames(names: string[]): string[][] {
  const pairs = names.map(withCompanionFiles).filter((pair) => pair.length > 1 && pair.every((name) => names.includes(name)));
  const paired = new Set(pairs.flat());
  return [...pairs, ...names.filter((name) => !paired.has(name)).map((name) => [name])];
}

/** Moves everything the engine wrote, so that additional files of a custom command arrive as well. */
async function publish(staging: string, folder: string): Promise<string[]> {
  const problems = await Promise.all(groupedNames(await readdir(staging)).map((names) => moveIntoPlace(
    names.map((name) => ({ from: path.join(staging, name), to: path.join(folder, name), aside: `${staging}-${name}` })),
  )));
  // Fails, as it should, when a finished file could not be moved at all.
  await rmdir(staging).catch(() => undefined);
  return problems.filter((problem) => problem !== undefined);
}

/**
 * Replaces files that exist already. The new ones are written into a folder beside them first,
 * so a failed or cancelled run leaves the earlier files as they were.
 */
export async function replaceOutputs(paths: string[], write: (locate: Locate) => Promise<void>): Promise<void> {
  await Promise.all(paths.map(assertReplaceable));
  const stagingFolders = new Map<string, string>();
  try {
    for (const folder of new Set(paths.map((outputPath) => path.dirname(outputPath)))) {
      stagingFolders.set(folder, await mkdtemp(path.join(folder, STAGING_PREFIX)).catch((error: unknown) => {
        throw new Error(`无法在“${folder}”里创建临时文件夹，替换已有文件时需要它（${errorCode(error)}）`);
      }));
    }
    await write((outputPath) => stagedPath(stagingFolders.get(path.dirname(outputPath)) ?? '', outputPath));
  } catch (error) {
    const unfinished = [...stagingFolders.values()];
    await Promise.all(unfinished.map((staging) => rm(staging, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined)));
    throw error;
  }
  const problems = await Promise.all([...stagingFolders].map(([folder, staging]) => publish(staging, folder)));
  if (problems.flat().length) throw new NotReplacedError(problems.flat().join('\n'));
}
