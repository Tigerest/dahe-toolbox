import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { beforeEach, expect, it, vi } from 'vitest';
import { previewMedia } from './preview';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

const clip = fileURLToPath(import.meta.url);
const withPlayer = { pathOf: async () => 'C:\\mpv.exe' };

function playerThat(emits: 'spawn' | 'error', value?: Error) {
  const player = Object.assign(new EventEmitter(), { unref: vi.fn() });
  vi.mocked(spawn).mockImplementation(() => {
    setImmediate(() => player.emit(emits, value));
    return player as unknown as ReturnType<typeof spawn>;
  });
  return player;
}

beforeEach(() => { vi.mocked(spawn).mockReset(); });

it('starts a detached player and lets go of it', async () => {
  const player = playerThat('spawn');
  expect(await previewMedia(withPlayer, clip)).toEqual({ ok: true });
  expect(spawn).toHaveBeenCalledWith('C:\\mpv.exe', ['--force-window=yes', '--', clip], expect.objectContaining({ detached: true, stdio: 'ignore', cwd: homedir() }));
  expect(player.unref).toHaveBeenCalled();
});

it('reports a player that does not start', async () => {
  playerThat('error', new Error('spawn EACCES'));
  expect(await previewMedia(withPlayer, clip)).toEqual({ ok: false, error: 'mpv 启动失败：spawn EACCES' });
});

it('does not start a player without a file or an installed mpv', async () => {
  expect(await previewMedia(withPlayer, `${clip}.missing`)).toEqual({ ok: false, error: '预览文件不存在或无法读取' });
  expect(await previewMedia(withPlayer, fileURLToPath(new URL('.', import.meta.url)))).toEqual({ ok: false, error: '预览目标不是文件' });
  expect(await previewMedia({ pathOf: async () => undefined }, clip)).toEqual({ ok: false, error: '未检测到可用的 mpv 核心' });
  expect(spawn).not.toHaveBeenCalled();
});
