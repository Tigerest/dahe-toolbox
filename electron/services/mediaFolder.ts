import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { STAGING_PREFIX } from '../execution/replacement';

const MAX_FILES = 5000;

export const MEDIA_EXTENSIONS: ReadonlySet<string> = new Set([
  '3gp', 'aac', 'ac3', 'aiff', 'ape', 'ass', 'avi', 'bmp', 'flac', 'flv', 'gif',
  'jpeg', 'jpg', 'm2ts', 'm4a', 'm4v', 'mka', 'mkv', 'mov', 'mp3', 'mp4', 'mpeg',
  'mpg', 'mts', 'ogg', 'opus', 'png', 'srt', 'ssa', 'sup', 'ts', 'vtt', 'wav',
  'webm', 'webp', 'wmv',
]);

function isMediaFile(fileName: string): boolean {
  return MEDIA_EXTENSIONS.has(path.extname(fileName).slice(1).toLowerCase());
}

/**
 * Media files below a folder: each folder's own files in natural order, then its
 * subfolders level by level. Unreadable folders and links are skipped.
 */
export async function collectMediaFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const folders = [root];
  // Subfolders are appended while the list is read.
  for (const folder of folders) {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    for (const entry of entries) {
      // It holds the unfinished files of a running export.
      if (entry.name.startsWith(STAGING_PREFIX)) continue;
      const entryPath = path.join(folder, entry.name);
      if (entry.isDirectory()) folders.push(entryPath);
      else if (entry.isFile() && isMediaFile(entry.name)) files.push(entryPath);
      if (files.length >= MAX_FILES) return files;
    }
  }
  return files;
}
