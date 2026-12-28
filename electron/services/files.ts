import { stat } from 'node:fs/promises';

const MISSING_FILE_CODES = new Set<unknown>(['ENOENT', 'ENOTDIR']);

function errorCode(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}

/** The paths that exist. A path that cannot be checked throws, because treating it as free could overwrite a file. */
export async function existingFiles(paths: string[]): Promise<string[]> {
  const exists = await Promise.all(paths.map((filePath) => stat(filePath).then(() => true, (error: unknown) => {
    if (MISSING_FILE_CODES.has(errorCode(error))) return false;
    throw error;
  })));
  return paths.filter((_, index) => exists[index]);
}

/** Why the path cannot be opened as a file, in the caller's words, or undefined when it can. */
export async function fileProblem(filePath: string, messages: { notAFile: string; unreadable: string }): Promise<string | undefined> {
  try {
    return (await stat(filePath)).isFile() ? undefined : messages.notAFile;
  } catch {
    return messages.unreadable;
  }
}
