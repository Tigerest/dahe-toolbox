import { readdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { promises as originalFs } from 'original-fs';

const LAUNCHER_FOLDER = /^ns\w+\.tmp$/i;
const APP_FOLDER = 'app';
const ABANDONED_FOLDER = /^ns\w+\.tmp\.abandoned$/i;
/** A launcher that is still unpacking does not look in use at every moment. */
const MINIMUM_AGE_MS = 24 * 60 * 60 * 1000;

function isUnpackedCopy(program: string): boolean {
  const folder = path.dirname(program);
  return path.basename(folder) === APP_FOLDER && LAUNCHER_FOLDER.test(path.basename(path.dirname(folder)));
}

/**
 * Path of the portable program the user started. It unpacks a copy of the app, runs it and removes it at the end.
 * An installed app can inherit the variable from another portable program that started it.
 */
export const portableProgram = isUnpackedCopy(process.execPath) ? process.env.PORTABLE_EXECUTABLE_FILE : undefined;

/**
 * Removes copies whose launcher could not clean up, for example because Windows shut down.
 * They lie beside the running one, as `<temporary folder>/ns….tmp/app/<program>.exe`.
 */
export async function removeAbandonedCopies(program = process.execPath): Promise<void> {
  if (!isUnpackedCopy(program)) return;
  const launcherFolder = path.dirname(path.dirname(program));
  const temporary = path.dirname(launcherFolder);
  for (const name of await readdir(temporary)) {
    const folder = path.join(temporary, name);
    if (!LAUNCHER_FOLDER.test(name) || folder === launcherFolder) continue;
    const unpacked = await stat(path.join(folder, APP_FOLDER, path.basename(program))).catch(() => undefined);
    if (!unpacked || Date.now() - unpacked.ctimeMs < MINIMUM_AGE_MS) continue;
    // Windows refuses to rename a folder that is in use, so a running copy stays complete.
    await rename(folder, `${folder}.abandoned`).catch(() => undefined);
  }
  for (const name of await readdir(temporary)) {
    if (!ABANDONED_FOLDER.test(name)) continue;
    // In Electron, the usual `fs` takes app.asar for a folder and cannot remove it.
    await originalFs.rm(path.join(temporary, name), { recursive: true, force: true })
      .catch((error: unknown) => console.error('[main] an old copy was not removed', error));
  }
}
