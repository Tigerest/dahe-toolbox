import { stat } from 'node:fs/promises';

export function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

/** An unreadable path counts as existing, so that nothing is ever deleted or replaced by mistake. */
export async function exists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    return errorCode(error) !== 'ENOENT';
  }
}
