import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EngineName } from '../../shared/ipc';
import type { MediaSourceInfo } from '../../shared/types';
import { createInspector } from './inspection';

let folder: string;
let clip: string;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'dahe-inspection-'));
  clip = path.join(folder, 'clip.mkv');
  await writeFile(clip, 'media');
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const infoFor = (sourcePath: string): MediaSourceInfo => ({
  sourcePath, containerType: 'Matroska', tracks: [], attachments: [], chapterEntries: 0, chapterEditions: [],
});
const allEngines = { pathOf: async (name: EngineName) => `C:\\${name}.exe` };
const without = (missing: EngineName) => ({ pathOf: async (name: EngineName) => (name === missing ? undefined : `C:\\${name}.exe`) });

describe('createInspector', () => {
  it('passes both tools to the inspection', async () => {
    const calls: unknown[] = [];
    const inspect = createInspector(allEngines, async (tools, sourcePath) => { calls.push(tools); return infoFor(sourcePath); });
    expect(await inspect(clip)).toEqual({ ok: true, info: infoFor(clip) });
    expect(calls).toEqual([{ mkvmerge: 'C:\\mkvmerge.exe', mkvextract: 'C:\\mkvextract.exe' }]);
  });

  it('explains why a file cannot be inspected', async () => {
    const unused = async (): Promise<MediaSourceInfo> => { throw new Error('should not run'); };
    expect(await createInspector(allEngines, unused)(folder)).toEqual({ ok: false, error: '识别目标不是文件' });
    expect(await createInspector(allEngines, unused)(path.join(folder, 'gone.mkv'))).toEqual({ ok: false, error: '媒体文件不存在或无法读取' });
    expect(await createInspector(without('mkvmerge'), unused)(clip)).toEqual({ ok: false, error: '未检测到可用的 mkvmerge 核心' });
    expect(await createInspector(without('mkvextract'), unused)(clip)).toEqual({ ok: false, error: '未检测到可用的 mkvextract 核心，无法安全读取章节' });
    expect(await createInspector(allEngines, async () => { throw new Error('读取媒体轨道超时'); })(clip)).toEqual({ ok: false, error: '读取媒体轨道超时' });
  });

  it('inspects only a few files at a time and finishes all of them', async () => {
    let running = 0;
    let mostAtOnce = 0;
    const inspect = createInspector(allEngines, async (_tools, sourcePath) => {
      running += 1;
      mostAtOnce = Math.max(mostAtOnce, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return infoFor(sourcePath);
    }, 4);
    const results = await Promise.all(Array.from({ length: 20 }, () => inspect(clip)));
    expect(results.every((result) => result.ok)).toBe(true);
    expect(mostAtOnce).toBe(4);
  });
});
