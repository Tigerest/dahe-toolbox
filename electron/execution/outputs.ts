import { mkdir, rm, stat, utimes } from 'node:fs/promises';
import path from 'node:path';
import type { ExecutionTask } from '../../shared/types';
import { errorCode, exists } from './fileAccess';
import { replaceOutputs, type Locate } from './replacement';

const OUTPUT_EXISTS = '输出文件已存在；如需替换，请开启“允许覆盖”';

interface OutputPlan {
  paths: string[];
  /** Why the task stops when an output exists and may not be replaced. */
  existsMessage?: string;
}

/** Windows refuses to "create" the root of a local drive, even with `recursive`, although it exists. */
async function ensureFolder(folder: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
  } catch (error) {
    const isFolder = await stat(folder).then((entry) => entry.isDirectory(), () => false);
    // Node's own message for a missing drive names neither the drive nor the folder.
    if (!isFolder) throw new Error(`无法创建输出目录：${folder}（${errorCode(error)}）`);
  }
}

async function copyTimestamps(sourcePath: string, outputPaths: string[]): Promise<void> {
  // The export is finished, so a source that is gone by now must not make it fail.
  const source = await stat(sourcePath).catch(() => undefined);
  if (!source) return;
  const { atime, mtime } = source;
  await Promise.all(outputPaths.map((outputPath) => utimes(outputPath, atime, mtime).catch(() => undefined)));
}

/** The same file has the same identity under every spelling: a mapped drive, a network path or a linked folder. */
async function fileIdentity(filePath: string): Promise<string | undefined> {
  const entry = await stat(filePath, { bigint: true }).catch(() => undefined);
  // Some network drives do not number their files.
  return entry?.ino ? `${entry.dev}:${entry.ino}:${entry.size}:${entry.mtimeNs}` : undefined;
}

/** A source must not be replaced by its own export. The interface only compares the spelling of the paths. */
async function assertNoSource(paths: string[], sources: string[]): Promise<void> {
  const identities = new Set(await Promise.all(sources.map(fileIdentity)));
  const targets = await Promise.all(paths.map(fileIdentity));
  if (targets.some((identity) => identity && identities.has(identity))) throw new Error('输出路径与源文件相同，请更改后缀或输出目录。');
}

/** None of the files exists yet, so whatever is there after a failure is unfinished. */
async function createOutputs(paths: string[], write: (locate: Locate) => Promise<void>): Promise<void> {
  try {
    await write((outputPath) => outputPath);
  } catch (error) {
    await Promise.all(paths.map((outputPath) => rm(outputPath, { force: true }).catch(() => undefined)));
    throw error;
  }
}

/**
 * Runs `write` and takes care of the files around it: creates the folders, honours the
 * overwrite setting, copies the source timestamps, and removes what a failed or cancelled
 * run left behind. Files that existed before stay until the new ones are complete.
 */
export async function produceOutputs(task: ExecutionTask, plan: OutputPlan, write: (locate: Locate) => Promise<void>): Promise<void> {
  const { paths, existsMessage = OUTPUT_EXISTS } = plan;
  const { overwrite, preserveTimestamp } = task.parameters;
  await Promise.all(paths.map((outputPath) => ensureFolder(path.dirname(outputPath))));
  const replaces = (await Promise.all(paths.map(exists))).includes(true);
  // Not left to the engines: FFmpeg ends with exit code 0 when `-n` keeps it from writing.
  if (replaces && !overwrite) throw new Error(existsMessage);
  if (replaces) await assertNoSource(paths, task.sources);
  await (replaces ? replaceOutputs : createOutputs)(paths, async (locate) => {
    await write(locate);
    if (preserveTimestamp) await copyTimestamps(task.sources[0], paths.map(locate));
  });
}
