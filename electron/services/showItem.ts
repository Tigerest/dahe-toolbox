import { stat } from 'node:fs/promises';
import { shell } from 'electron';

/** Opens a folder, or shows a file selected in its folder. False when the path does not exist. */
export async function showItem(itemPath: string): Promise<boolean> {
  try {
    if ((await stat(itemPath)).isDirectory()) await shell.openPath(itemPath);
    else shell.showItemInFolder(itemPath);
    return true;
  } catch {
    return false;
  }
}
