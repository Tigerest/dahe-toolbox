import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionTask, MkvTrackSelection } from '../../shared/types';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import { runProcess } from '../process/runProcess';
import { runMkvextractJob } from './mkvextractJob';

vi.mock('../process/runProcess', () => ({ runProcess: vi.fn() }));

const SOURCE = 'source.mkv';

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'mkvextract-job-test-'));
  await writeFile(path.join(workspace, SOURCE), 'source');
  vi.mocked(runProcess).mockReset().mockResolvedValue({ code: 0, stdout: '', stderr: '' });
});

afterEach(() => rm(workspace, { recursive: true, force: true }));

function track(id: number, fileName: string, selected = true): MkvTrackSelection {
  return {
    key: `0:${id}`, sourceIndex: 0, id, type: 'subtitles', selected, language: 'chi', name: '', defaultTrack: false, forcedTrack: false,
    outputPath: path.join(workspace, fileName),
  };
}

function run(trackOptions: MkvTrackSelection[], tools = { mkvextract: 'mkvextract' }) {
  const task: ExecutionTask = {
    id: 'task',
    engine: 'mkvextract',
    featureId: 'track-extract',
    sources: [path.join(workspace, SOURCE)],
    outputDirectory: workspace,
    outputPath: path.join(workspace, 'output.srt'),
    parameters: DEFAULT_PARAMETERS,
    trackOptions,
  };
  return runMkvextractJob(task, tools, { signal: new AbortController().signal, reportProgress: () => undefined });
}

/** mkvextract writes the given files and then ends with the exit code. */
function mockExtraction(code: number, ...fileNames: string[]) {
  vi.mocked(runProcess).mockImplementation(async () => {
    await Promise.all(fileNames.map((fileName) => writeFile(path.join(workspace, fileName), 'partial')));
    return { code, stdout: '', stderr: '' };
  });
}

describe('runMkvextractJob', () => {
  it('treats warnings as a failure and removes every output', async () => {
    mockExtraction(1, 'a.srt', 'b.idx', 'b.sub');
    await expect(run([track(1, 'a.srt'), track(2, 'b.idx')])).rejects.toThrow('mkvextract 退出码 1');
    expect(await readdir(workspace)).toEqual([SOURCE]);
  });

  it('checks the .sub file that belongs to an .idx output', async () => {
    await writeFile(path.join(workspace, 'b.sub'), 'earlier result');
    await expect(run([track(2, 'b.IDX')])).rejects.toThrow('一项或多项轨道输出已存在；如需替换，请开启“允许覆盖”');
    expect(runProcess).not.toHaveBeenCalled();
    expect(await readdir(workspace)).toContain('b.sub');
  });

  it('ignores the outputs of tracks that are not selected', async () => {
    await writeFile(path.join(workspace, 'b.srt'), 'earlier result');
    await run([track(1, 'a.srt'), track(2, 'b.srt', false)]);
    expect(vi.mocked(runProcess).mock.calls[0][1]).toEqual([path.join(workspace, SOURCE), 'tracks', `1:${path.join(workspace, 'a.srt')}`]);
  });

  it('names a source that is missing', async () => {
    await rm(path.join(workspace, SOURCE));
    await expect(run([track(1, 'a.srt')])).rejects.toThrow(`媒体文件不存在或无法读取：${path.join(workspace, SOURCE)}`);
    expect(runProcess).not.toHaveBeenCalled();
  });

  it('needs mkvextract and a selected track', async () => {
    await expect(run([track(1, 'a.srt')], {} as { mkvextract: string })).rejects.toThrow('未检测到 mkvextract 核心');
    await expect(run([])).rejects.toThrow('请至少选择一条要提取的轨道');
  });
});
