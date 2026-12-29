import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionTask, MkvAttachmentOption, MkvChapterEdition } from '../../shared/types';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import { parseChapterXml } from '../mkv/chapterXml';
import { runProcess, type ProcessResult } from '../process/runProcess';
import type { ProgressUpdate } from './job';
import { runMkvmergeJob } from './mkvmergeJob';

vi.mock('../process/runProcess', () => ({ runProcess: vi.fn() }));

const TOOLS = { mkvmerge: 'mkvmerge', mkvpropedit: 'mkvpropedit' };
const ENDED: ProcessResult = { code: 0, stdout: '', stderr: '' };
const SOURCE = 'source.mkv';

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'mkvmerge-job-test-'));
  await writeFile(path.join(workspace, SOURCE), 'source');
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, workspace);
  vi.mocked(runProcess).mockReset().mockResolvedValue(ENDED);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(workspace, { recursive: true, force: true });
});

function task(changes: Partial<ExecutionTask> = {}): ExecutionTask {
  return {
    id: 'task',
    engine: 'mkvmerge',
    featureId: 'mkv-workshop',
    sources: [path.join(workspace, SOURCE)],
    outputDirectory: workspace,
    outputPath: path.join(workspace, 'output.mkv'),
    parameters: DEFAULT_PARAMETERS,
    ...changes,
  };
}

function chapters(start: string): MkvChapterEdition[] {
  return [{
    key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false,
    chapters: [{ key: 'chapter', start, hidden: false, enabled: true, displays: [{ key: 'title', title: 'Tom & Jerry', language: 'eng' }], children: [] }],
  }];
}

const RENAMED_FONT: MkvAttachmentOption = {
  key: 'font', sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: 'new.ttf', contentType: 'font/ttf', size: 3, description: 'new',
  originalFileName: 'old.ttf', originalContentType: 'font/ttf', originalDescription: '',
};

function run(job: ExecutionTask, tools: Parameters<typeof runMkvmergeJob>[1] = TOOLS, controller = new AbortController()) {
  const updates: ProgressUpdate[] = [];
  return { updates, finished: runMkvmergeJob(job, tools, { signal: controller.signal, reportProgress: (update) => updates.push(update) }) };
}

describe('runMkvmergeJob', () => {
  it('counts warnings as success and reports each percentage once', async () => {
    vi.mocked(runProcess).mockImplementation(async (_command, _args, options) => {
      options?.onStdout?.('Progress: 10%\r');
      options?.onStdout?.('Progress: 10%\rWarning: something\r\n');
      return { ...ENDED, code: 1, stdout: 'Warning: something\r\nMultiplexing took 0 seconds.\r\n' };
    });
    const { updates, finished } = run(task());
    await finished;
    expect(updates).toEqual([{ progress: 10 }]);
  });

  it('does not take a run that was ended from outside for one with warnings', async () => {
    vi.mocked(runProcess).mockResolvedValue({ ...ENDED, code: 1, stdout: 'Progress: 10%\rProgress: 11%\r' });
    await expect(run(task()).finished).rejects.toThrow('mkvmerge 被中断，没有写完输出文件');
  });

  it('is killed rather than asked to stop, because only FFmpeg reads commands from stdin', async () => {
    await run(task()).finished;
    expect(vi.mocked(runProcess).mock.calls[0][2]).not.toHaveProperty('stopInput');
  });

  it('fails with the message mkvmerge prints to stdout', async () => {
    vi.mocked(runProcess).mockResolvedValue({ code: 2, stdout: 'Error: The file is not recognized.\r\n', stderr: '' });
    await expect(run(task()).finished).rejects.toThrow('Error: The file is not recognized.');
  });

  it('refuses to replace an existing file', async () => {
    const job = task();
    await writeFile(job.outputPath, 'earlier result');
    await expect(run(job).finished).rejects.toThrow('输出文件已存在；如需替换，请开启“允许覆盖”');
    expect(runProcess).not.toHaveBeenCalled();
    await run({ ...job, parameters: { ...DEFAULT_PARAMETERS, overwrite: true } }).finished;
    expect(runProcess).toHaveBeenCalledOnce();
  });

  it('writes the chapters to a file that exists only during the run', async () => {
    let xml = '';
    vi.mocked(runProcess).mockImplementation(async (_command, args) => {
      xml = await readFile(args[args.indexOf('--chapters') + 1], 'utf8');
      return ENDED;
    });
    await run(task({ chapterEditions: chapters('00:00:01') })).finished;
    expect(xml).toContain('<ChapterString>Tom &amp; Jerry</ChapterString>');
    expect(await readdir(workspace)).toEqual([SOURCE]);
  });

  describe('with the chapters of a source', () => {
    const original = [
      '<Chapters><EditionEntry><EditionDisplay><EditionString>导演剪辑版</EditionString></EditionDisplay><EditionFlagDefault>1</EditionFlagDefault>',
      '<ChapterAtom><ChapterTimeStart>00:00:01</ChapterTimeStart><ChapterSegmentUID format="hex">00112233445566778899aabbccddeeff</ChapterSegmentUID>',
      '<ChapterDisplay><ChapterString>Tom &amp; Jerry</ChapterString><ChapterLanguage>eng</ChapterLanguage></ChapterDisplay></ChapterAtom>',
      '</EditionEntry></Chapters>',
    ].join('');

    async function chapterFileFor(edit: (editions: MkvChapterEdition[]) => MkvChapterEdition[], isAccepted = true): Promise<string> {
      let used = '';
      vi.mocked(runProcess).mockImplementation(async (command, args) => {
        if (command === 'mkvextract') await writeFile(args[2], original);
        else if (args[3].endsWith('check.mks')) return { ...ENDED, code: isAccepted ? 0 : 2 };
        else used = await readFile(args[args.indexOf('--chapters') + 1], 'utf8');
        return ENDED;
      });
      const chapterEditions = edit(parseChapterXml(original).map((edition) => ({ ...edition, sourceIndex: 0 })));
      await run(task({ chapterEditions }), { ...TOOLS, mkvextract: 'mkvextract' }).finished;
      return used;
    }

    it('hands over the original file while they are unchanged', async () => {
      expect(await chapterFileFor((editions) => editions)).toBe(original);
    });

    it('writes them anew when mkvmerge does not accept the original file', async () => {
      const used = await chapterFileFor((editions) => editions, false);
      expect(used).not.toBe(original);
      expect(used).toContain('Tom &amp; Jerry');
    });

    it('writes edited chapters', async () => {
      const edited = await chapterFileFor(([edition]) => [{ ...edition, chapters: edition.chapters.map((chapter) => ({ ...chapter, start: '00:00:02' })) }]);
      expect(edited).toContain('00:00:02');
      expect(edited).toContain('Tom &amp; Jerry');
    });
  });

  it('leaves no temporary folder behind when a chapter is invalid', async () => {
    await expect(run(task({ chapterEditions: chapters('bad') })).finished).rejects.toThrow('章节时间格式无效：bad');
    expect(await readdir(workspace)).toEqual([SOURCE]);
  });

  it('writes changed attachment metadata into the finished file', async () => {
    const identification = JSON.stringify({ attachments: [{ id: 7, file_name: 'old.ttf', content_type: 'font/ttf', size: 3 }] });
    vi.mocked(runProcess).mockImplementation(async (_command, args) => (args.includes('--identify') ? { ...ENDED, stdout: identification } : ENDED));
    const job = task({ attachmentOptions: [RENAMED_FONT] });
    const { updates, finished } = run(job);
    await finished;
    expect(updates).toEqual([{ progress: 98 }]);
    expect(vi.mocked(runProcess).mock.calls.at(-1)?.slice(0, 2)).toEqual(['mkvpropedit', [
      job.outputPath,
      '--attachment-name', 'new.ttf', '--attachment-description', 'new', '--attachment-mime-type', 'font/ttf',
      '--update-attachment', '7',
    ]]);
  });

  it('removes the output when the metadata cannot be written', async () => {
    const job = task({ attachmentOptions: [RENAMED_FONT] });
    vi.mocked(runProcess).mockImplementation(async () => {
      await writeFile(job.outputPath, 'muxed');
      return ENDED;
    });
    await expect(run(job, { mkvmerge: 'mkvmerge' }).finished).rejects.toThrow('附件元数据编辑需要 mkvmerge 与 mkvpropedit 核心');
    expect(await readdir(workspace)).toEqual([SOURCE]);
  });

  it('needs mkvmerge', async () => {
    await expect(run(task(), {}).finished).rejects.toThrow('未检测到 mkvmerge 核心');
  });
});
