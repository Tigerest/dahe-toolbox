import { stat } from 'node:fs/promises';
import { dialog } from 'electron';
import type { AttachmentFile } from '../../shared/ipc';
import { collectMediaFiles, MEDIA_EXTENSIONS } from './mediaFolder';

const MAX_ATTACHMENTS = 200;
const ATTACHMENT_EXTENSIONS = ['ttf', 'otf', 'ttc', 'woff', 'woff2', 'jpg', 'jpeg', 'png', 'webp', 'xml', 'json', 'txt', 'cue'];
const ALL_FILES = { name: '所有文件', extensions: ['*'] };

/** The chosen paths, or an empty list when the user cancels. */
async function choose(options: Electron.OpenDialogOptions): Promise<string[]> {
  const result = await dialog.showOpenDialog(options);
  return result.canceled ? [] : result.filePaths;
}

export function selectFiles(): Promise<string[]> {
  return choose({
    title: '选择媒体文件',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '媒体与字幕文件', extensions: [...MEDIA_EXTENSIONS] }, ALL_FILES],
  });
}

export async function selectFolderFiles(): Promise<string[]> {
  const [folder] = await choose({ title: '选择媒体文件夹', properties: ['openDirectory'] });
  return folder ? collectMediaFiles(folder) : [];
}

export async function selectOutputDirectory(): Promise<string | null> {
  const [folder] = await choose({ title: '选择输出目录', properties: ['openDirectory', 'createDirectory'] });
  return folder ?? null;
}

export async function selectAttachments(): Promise<AttachmentFile[]> {
  const paths = await choose({
    title: '选择要写入 MKV 的附件',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '字体与常见附件', extensions: ATTACHMENT_EXTENSIONS }, ALL_FILES],
  });
  return Promise.all(paths.slice(0, MAX_ATTACHMENTS).map(async (filePath) => ({ path: filePath, size: (await stat(filePath)).size })));
}
