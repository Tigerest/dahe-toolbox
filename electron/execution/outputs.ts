import { mkdir, rm, stat, utimes } from 'node:fs/promises';
import path from 'node:path';
import type { ExecutionTask } from '../../shared/types';

const OUTPUT_EXISTS = '输出文件已存在；如需替换，请开启“允许覆盖”';

interface OutputPlan {
  paths: string[];
  /** Why the task stops when an output exists and may not be replaced. */
  existsMessage?: string;
}

/** An unreadable path counts as existing, so that cleaning up can never delete a file the task did not create. */
async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

/** Windows refuses to "create" the root of a local drive, even with `recursive`, although it exists. */
async function ensureFolder(folder: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
  } catch (error) {
    const isFolder = await stat(folder).then((entry) => entry.isDirectory(), () => false);
    // Node's own message for a missing drive names neither the drive nor the folder.
    if (!isFolder) throw new Error(`无法创建输出目录：${folder}（${(error as NodeJS.ErrnoException).code}）`);
  }
}

async function copyTimestamps(sourcePath: string, outputPaths: string[]): Promise<void> {
  const { atime, mtime } = await stat(sourcePath);
  await Promise.all(outputPaths.map((outputPath) => utimes(outputPath, atime, mtime).catch(() => undefined)));
}

/**
 * Runs `write` and takes care of the files around it: creates the folders, honours the
 * overwrite setting, copies the source timestamps, and removes what a failed or cancelled
 * run left behind. Files that existed before are never deleted.
 */
export async function produceOutputs(task: ExecutionTask, plan: OutputPlan, write: () => Promise<void>): Promise<void> {
  const { paths, existsMessage = OUTPUT_EXISTS } = plan;
  await Promise.all(paths.map((outputPath) => ensureFolder(path.dirname(outputPath))));
  const existing = await Promise.all(paths.map(exists));
  // Not left to the engines: FFmpeg ends with exit code 0 when `-n` keeps it from writing.
  if (!task.parameters.overwrite && existing.includes(true)) throw new Error(existsMessage);
  try {
    await write();
    if (task.parameters.preserveTimestamp) await copyTimestamps(task.sources[0], paths);
  } catch (error) {
    const created = paths.filter((_outputPath, index) => !existing[index]);
    await Promise.all(created.map((outputPath) => rm(outputPath, { force: true }).catch(() => undefined)));
    throw error;
  }
}
