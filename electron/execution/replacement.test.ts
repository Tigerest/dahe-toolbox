import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync, watch } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotReplacedError, replaceOutputs } from './replacement';

let folder: string;
let target: string;
const openedElsewhere: ChildProcess[] = [];

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'replacement-test-'));
  target = path.join(folder, 'clip.mkv');
  await writeFile(target, 'earlier');
});

afterEach(async () => {
  await Promise.all(openedElsewhere.splice(0).map((holder) => new Promise((resolve) => { holder.once('close', resolve); holder.kill(); })));
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
});

const read = (filePath: string) => readFile(filePath, 'utf8');
const replaceWith = (content: string, paths = [target]) => replaceOutputs(paths, async (locate) => {
  await Promise.all(paths.map((outputPath) => writeFile(locate(outputPath), content)));
});

/** Keeps a file open in another program, the way players do. */
async function openElsewhere(share: string, filePath = target): Promise<void> {
  const script = `$file = [IO.File]::Open('${filePath}', 'Open', 'Read', '${share}'); 'open'; Start-Sleep 60`;
  const holder = spawn('powershell', ['-NoProfile', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
  openedElsewhere.push(holder);
  await new Promise((resolve) => { holder.stdout?.once('data', resolve); });
}

describe('replaceOutputs', () => {
  it('keeps the earlier file until the new one is complete', async () => {
    await replaceOutputs([target], async (locate) => {
      expect(path.basename(locate(target))).toBe('clip.mkv');
      await writeFile(locate(target), 'new');
      expect(await read(target)).toBe('earlier');
    });
    expect(await read(target)).toBe('new');
    expect(await readdir(folder)).toEqual(['clip.mkv']);
  });

  it('leaves everything as it was when writing fails', async () => {
    const added = path.join(folder, 'added.mkv');
    const failed = replaceOutputs([target, added], async (locate) => {
      await writeFile(locate(target), 'unfinished');
      await writeFile(locate(added), 'unfinished');
      throw new Error('编码失败');
    });
    await expect(failed).rejects.toThrow('编码失败');
    expect(await readdir(folder)).toEqual(['clip.mkv']);
    expect(await read(target)).toBe('earlier');
  });

  it('serves several folders, new files and files that the task did not name', async () => {
    const other = path.join(folder, 'other');
    await mkdir(other);
    const added = path.join(other, 'clip.mkv');
    await replaceOutputs([target, added], async (locate) => {
      await writeFile(locate(target), 'first');
      await writeFile(locate(added), 'second');
      await writeFile(path.join(path.dirname(locate(added)), 'segment.ts'), 'segment');
    });
    expect([await read(target), await read(added)]).toEqual(['first', 'second']);
    expect(await readdir(other)).toEqual(['clip.mkv', 'segment.ts']);
    expect(await readdir(folder)).toEqual(['clip.mkv', 'other']);
  });

  it('replaces both files of a VobSub subtitle', async () => {
    const pair = ['x.idx', 'x.sub'].map((name) => path.join(folder, name));
    await writeFile(pair[1], 'earlier');
    await replaceWith('new', pair);
    expect(await Promise.all(pair.map(read))).toEqual(['new', 'new']);
    expect(await readdir(folder)).toEqual(['clip.mkv', 'x.idx', 'x.sub']);
  });

  it('keeps the earlier file when the engine writes none', async () => {
    await replaceOutputs([target], async () => undefined);
    expect(await read(target)).toBe('earlier');
    expect(await readdir(folder)).toEqual(['clip.mkv']);
  });

  it('refuses a read-only file and a folder before anything is written', async () => {
    const write = vi.fn();
    await chmod(target, 0o444);
    await expect(replaceOutputs([target], write)).rejects.toThrow(`无法替换“${target}”，它可能是只读文件，或正被其它程序使用`);
    await chmod(target, 0o666);
    const directory = path.join(folder, 'folder.mkv');
    await mkdir(directory);
    await expect(replaceOutputs([directory], write)).rejects.toThrow(`无法替换“${directory}”`);
    expect(write).not.toHaveBeenCalled();
    expect((await stat(target)).size).toBe('earlier'.length);
  });

  describe.runIf(process.platform === 'win32')('on Windows', () => {
    it('explains why a folder that takes no new entries is not enough', async () => {
      const everyone = '*S-1-1-0';
      spawnSync('icacls', [folder, '/deny', `${everyone}:(AD)`], { windowsHide: true });
      await expect(replaceWith('new')).rejects.toThrow(`无法在“${folder}”里创建临时文件夹，替换已有文件时需要它（EPERM）`);
      spawnSync('icacls', [folder, '/remove:d', everyone], { windowsHide: true });
      expect(await read(target)).toBe('earlier');
    });

    it('gives MKVToolNix a form of the path that may be longer than 259 characters', async () => {
      const long = path.join(folder, `${'x'.repeat(254 - folder.length)}.mkv`);
      expect(long).toHaveLength(259);
      await writeFile(long, 'earlier');
      await replaceOutputs([long], async (locate) => {
        expect(locate(long)).toMatch(/^\\\\\?\\/);
        expect(locate(target)).not.toMatch(/^\\\\/);
        await writeFile(locate(long), 'new');
      });
      expect(await read(long)).toBe('new');
    });
  });

  describe.runIf(process.platform === 'win32')('while another program has the file open', () => {
    it('refuses at once when that program does not let others write', async () => {
      await openElsewhere('Read');
      const write = vi.fn();
      await expect(replaceOutputs([target], write)).rejects.toThrow('正被其它程序使用（EBUSY）');
      expect(write).not.toHaveBeenCalled();
    });

    it('waits for a program that holds the file for a moment', async () => {
      await openElsewhere('ReadWrite');
      const [holder] = openedElsewhere.splice(0);
      setTimeout(() => holder.kill(), 700);
      await replaceWith('new');
      expect(await read(target)).toBe('new');
      expect(await readdir(folder)).toEqual(['clip.mkv']);
    });

    it('replaces a file that may be renamed', async () => {
      await openElsewhere('ReadWrite,Delete');
      await replaceWith('new');
      expect(await read(target)).toBe('new');
      expect(await readdir(folder)).toEqual(['clip.mkv']);
    });

    // Another program could open it there, and then it could not be taken back.
    it('does not put a new .idx in place while the earlier .sub cannot be moved', async () => {
      const [idx, sub] = ['x.idx', 'x.sub'].map((name) => path.join(folder, name));
      await Promise.all([idx, sub].map((file) => writeFile(file, 'earlier')));
      await openElsewhere('ReadWrite', sub);
      const seen = new Set<string>();
      let isFinished = false;
      const look = () => {
        try { seen.add(readFileSync(idx, 'utf8')); } catch { /* It is being moved. */ }
        if (!isFinished) setImmediate(look);
      };
      look();
      await expect(replaceWith('new', [idx, sub])).rejects.toThrow(NotReplacedError);
      isFinished = true;
      expect([...seen]).toEqual(['earlier']);
    });

    it('keeps the new file under another name when the earlier one cannot be moved', async () => {
      await openElsewhere('ReadWrite');
      await writeFile(path.join(folder, 'clip_new.mkv'), 'taken');
      const kept = path.join(folder, 'clip_new2.mkv');
      await expect(replaceWith('new')).rejects.toThrow(new NotReplacedError(`无法替换“${target}”，可能正被其它程序使用。新文件已经导出完成，保存在“${kept}”`));
      expect([await read(target), await read(kept)]).toEqual(['earlier', 'new']);
      expect(await readdir(folder)).toEqual(['clip.mkv', 'clip_new.mkv', 'clip_new2.mkv']);
    });

    it('does not touch the earlier file while the new one is in use', async () => {
      const renamed: Array<string | null> = [];
      const watcher = watch(folder, (event, name) => { if (event === 'rename') renamed.push(name); });
      const failed = replaceOutputs([target], async (locate) => {
        await writeFile(locate(target), 'new');
        await openElsewhere('ReadWrite', locate(target));
      });
      await expect(failed).rejects.toThrow(NotReplacedError);
      watcher.close();
      expect(renamed.filter((name) => name?.endsWith('clip.mkv'))).toEqual([]);
      expect(await read(target)).toBe('earlier');
    });

    it.each(['x.idx', 'x.sub'])('never replaces only one half of a VobSub subtitle (%s is open)', async (open) => {
      const pair = ['x.idx', 'x.sub'].map((name) => path.join(folder, name));
      await Promise.all(pair.map((file) => writeFile(file, 'earlier')));
      await openElsewhere('ReadWrite', path.join(folder, open));
      const kept = ['x_new.idx', 'x_new.sub'].map((name) => path.join(folder, name));
      await expect(replaceWith('new', pair)).rejects.toThrow(`无法替换“${pair[0]}”和“${pair[1]}”，可能正被其它程序使用。新文件已经导出完成，保存在“${kept[0]}”和“${kept[1]}”`);
      expect(await Promise.all([...pair, ...kept].map(read))).toEqual(['earlier', 'earlier', 'new', 'new']);
      expect(await readdir(folder)).toHaveLength(5);
    });
  });
});
