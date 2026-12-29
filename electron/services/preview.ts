import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import type { Outcome } from '../../shared/ipc';
import type { Engines } from './engines';
import { fileProblem } from './files';

/** Starts the player on its own, so it stays open when this app quits. */
function openPlayer(player: string, filePath: string): Promise<Outcome> {
  return new Promise((resolve) => {
    const child = spawn(player, ['--force-window=yes', '--', filePath], {
      // Windows cannot remove the working folder of a running program, and the portable version removes its own at the end.
      cwd: homedir(),
      detached: true,
      windowsHide: false,
      shell: false,
      stdio: 'ignore',
    });
    child.once('spawn', () => {
      child.unref();
      resolve({ ok: true });
    });
    child.once('error', (error) => resolve({ ok: false, error: `mpv 启动失败：${error.message}` }));
  });
}

export async function previewMedia(engines: Pick<Engines, 'pathOf'>, filePath: string): Promise<Outcome> {
  const problem = await fileProblem(filePath, { notAFile: '预览目标不是文件', unreadable: '预览文件不存在或无法读取' });
  if (problem) return { ok: false, error: problem };
  const player = await engines.pathOf('mpv');
  return player ? openPlayer(player, filePath) : { ok: false, error: '未检测到可用的 mpv 核心' };
}
