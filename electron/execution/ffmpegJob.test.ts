import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionTask, TaskParameters } from '../../shared/types';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import { runProcess, type ProcessResult } from '../process/runProcess';
import { runFfmpegJob } from './ffmpegJob';
import type { ProgressUpdate } from './job';

vi.mock('../process/runProcess', () => ({ runProcess: vi.fn() }));

const TOOLS = { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
const ENDED: ProcessResult = { code: 0, stdout: '', stderr: '' };

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'ffmpeg-job-test-'));
  await writeFile(path.join(workspace, "it's 1.mkv"), 'one');
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, workspace);
  vi.mocked(runProcess).mockReset().mockResolvedValue(ENDED);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(workspace, { recursive: true, force: true });
});

function task(changes: Partial<ExecutionTask> = {}, parameters: Partial<TaskParameters> = {}): ExecutionTask {
  return {
    id: 'task',
    engine: 'ffmpeg',
    featureId: 'video-transcode',
    sources: [path.join(workspace, "it's 1.mkv")],
    outputDirectory: workspace,
    outputPath: path.join(workspace, 'output.mp4'),
    parameters: { ...DEFAULT_PARAMETERS, ...parameters },
    ...changes,
  };
}

function run(job: ExecutionTask, tools: Parameters<typeof runFfmpegJob>[1] = TOOLS, signal = new AbortController().signal) {
  const updates: ProgressUpdate[] = [];
  return { updates, finished: runFfmpegJob(job, tools, { signal, reportProgress: (update) => updates.push(update) }) };
}

/** Lets ffprobe report `duration` for every source and hands FFmpeg's call to `encode`. */
function mockEngines(duration: number, encode: (args: string[], options: NonNullable<Parameters<typeof runProcess>[2]>) => ProcessResult | Promise<ProcessResult>) {
  vi.mocked(runProcess).mockImplementation(async (command, args, options = {}) => (
    command === 'ffprobe' ? { ...ENDED, stdout: `${duration}\n` } : encode(args, options)
  ));
}

const demuxingError = (reason: string) => `[in#0/matroska,webm @ 0001] Error during demuxing: ${reason}\n`;

const temporaryFolders = async () => (await readdir(workspace)).filter((name) => name.startsWith('dahe-'));

describe('runFfmpegJob', () => {
  it('measures the progress of a trimmed task against the trimmed length', async () => {
    mockEngines(100, (_args, { onStdout }) => {
      onStdout?.('out_time=00:00:05.000000\nspeed=2x\nprogress=continue\n');
      return ENDED;
    });
    const { updates, finished } = run(task({}, { trimStart: '00:00:10', trimEnd: '00:00:30' }));
    await finished;
    expect(updates).toEqual([{ progress: 25, speed: '2x', etaSeconds: 7.5 }]);
  });

  it('refuses a trim that starts after the end of the source', async () => {
    mockEngines(10, () => ENDED);
    await expect(run(task({}, { trimStart: '00:00:10' })).finished).rejects.toThrow('剪辑起点超出媒体时长，请检查开始时间。');
    await expect(run(task({}, { trimStart: '00:00:09' })).finished).resolves.toBeUndefined();
  });

  it('trims a source that is longer than ffprobe estimates', async () => {
    vi.mocked(runProcess).mockImplementation(async (command, args) => {
      if (command !== 'ffprobe') return ENDED;
      if (args.includes('format=start_time')) return { ...ENDED, stdout: '500.0\n' };
      return { ...ENDED, stdout: args.includes('-read_intervals') ? '509.98\n510.00\n510.02\n' : '4.2\n' };
    });
    await expect(run(task({}, { trimStart: '00:00:10' })).finished).resolves.toBeUndefined();
    await expect(run(task({}, { trimStart: '00:00:11', overwrite: true })).finished).rejects.toThrow('剪辑起点超出媒体时长');
  });

  it('allows any trim start when the length is unknown or changed by input options', async () => {
    mockEngines(0, () => ENDED);
    await run(task({}, { trimStart: '00:00:10' })).finished;
    mockEngines(10, () => ENDED);
    await run(task({}, { trimStart: '00:00:10', customInputArgs: '-stream_loop 3' })).finished;
    expect(vi.mocked(runProcess).mock.calls.filter(([command]) => command === 'ffmpeg')).toHaveLength(2);
  });

  it('counts the length of all inputs of a merge', async () => {
    mockEngines(10, (_args, { onStdout }) => {
      onStdout?.('out_time=00:00:05.0\nspeed=1x\nprogress=continue\n');
      return ENDED;
    });
    const { updates, finished } = run(task({ featureId: 'video-merge', sources: [path.join(workspace, "it's 1.mkv"), 'C:\\b.mkv'] }));
    await finished;
    expect(updates[0].progress).toBe(25);
  });

  it('feeds a merge from a list file that exists only during the run', async () => {
    let list = '';
    mockEngines(10, async (args) => {
      list = await readFile(args[args.indexOf('-i') + 1], 'utf8');
      return ENDED;
    });
    const source = path.join(workspace, "it's 1.mkv");
    await run(task({ featureId: 'video-merge', sources: [source, 'C:\\b.mkv'] })).finished;
    expect(list).toBe(`ffconcat version 1.0\nfile '${source.replace("'", "'\\''")}'\nfile 'C:\\b.mkv'`);
    expect(await temporaryFolders()).toEqual([]);
  });

  it('leaves no temporary folder behind when the command cannot be built', async () => {
    const { finished } = run(task({ featureId: 'video-merge', sources: ['C:\\a.mkv', 'C:\\b.mkv'] }, { customOutputArgs: '"broken' }));
    await expect(finished).rejects.toThrow('自定义参数包含未闭合的引号');
    expect(runProcess).not.toHaveBeenCalled();
    expect(await temporaryFolders()).toEqual([]);
  });

  it('asks FFmpeg to stop through stdin', async () => {
    const { signal } = new AbortController();
    await run(task(), TOOLS, signal).finished;
    expect(runProcess).toHaveBeenLastCalledWith('ffmpeg', expect.arrayContaining(['-progress', 'pipe:1']), expect.objectContaining({ signal, stopInput: 'q\n' }));
  });

  it('works without ffprobe, but not without FFmpeg', async () => {
    await run(task(), { ffmpeg: 'ffmpeg' }).finished;
    expect(runProcess).toHaveBeenCalledOnce();
    await expect(run(task(), { ffprobe: 'ffprobe' }).finished).rejects.toThrow('未检测到 FFmpeg 核心');
  });

  it('refuses a merge with an input that cannot be read', async () => {
    vi.mocked(runProcess).mockImplementation(async (_command, args) => (args.includes('C:\\broken.mkv') ? { ...ENDED, code: 1 } : ENDED));
    const { finished } = run(task({ featureId: 'video-merge', sources: ['C:\\a.mkv', 'C:\\broken.mkv'] }));
    await expect(finished).rejects.toThrow('媒体文件不存在或无法读取：C:\\broken.mkv');
    expect(vi.mocked(runProcess).mock.calls.map(([command]) => command)).toEqual(['ffprobe', 'ffprobe']);
  });

  it('merges inputs whose length is not known in time', async () => {
    vi.mocked(runProcess).mockImplementation(async (command) => (command === 'ffprobe' ? { ...ENDED, code: null, failure: 'timeout' } : ENDED));
    await run(task({ featureId: 'video-merge', sources: ['C:\\a.mkv', 'C:\\b.mkv'], parameters: { ...DEFAULT_PARAMETERS, preserveTimestamp: false } })).finished;
    expect(vi.mocked(runProcess).mock.lastCall?.[0]).toBe('ffmpeg');
  });

  it('refuses to replace an existing file, which FFmpeg itself would report as success', async () => {
    const job = task();
    await writeFile(job.outputPath, 'earlier result');
    await expect(run(job).finished).rejects.toThrow('输出文件已存在；如需替换，请开启“允许覆盖”');
    expect(runProcess).not.toHaveBeenCalled();
    expect(await readFile(job.outputPath, 'utf8')).toBe('earlier result');
  });

  it('fails when the rest of a source cannot be read, although FFmpeg does not', async () => {
    mockEngines(10, () => ({ ...ENDED, stderr: demuxingError('Permission denied') }));
    await expect(run(task()).finished).rejects.toThrow('Error during demuxing: Permission denied');
  });

  // What FFmpeg says depends on the damage: a wrong size, for example, asks for an impossible amount of memory.
  it.each(['Invalid data found when processing input', 'Cannot allocate memory', 'Not yet implemented in FFmpeg, patches welcome'])('exports a damaged source as far as it goes (%s)', async (reason) => {
    mockEngines(10, () => ({ ...ENDED, stderr: demuxingError(reason) }));
    await expect(run(task()).finished).resolves.toBeUndefined();
  });

  it('fails with the end of the log and removes the partial output', async () => {
    const job = task();
    mockEngines(10, async () => {
      await writeFile(job.outputPath, 'partial');
      return { code: 1, stdout: 'progress=end\n', stderr: 'frame= 1\nNo space left on device\n' };
    });
    await expect(run(job).finished).rejects.toThrow('No space left on device');
    expect(await readdir(workspace)).toEqual(["it's 1.mkv"]);
  });
});
