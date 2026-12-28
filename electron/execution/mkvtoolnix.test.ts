import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runProcess } from '../process/runProcess';
import { runMkvTool } from './mkvtoolnix';

vi.mock('../process/runProcess', () => ({ runProcess: vi.fn() }));

const context = { signal: new AbortController().signal, reportProgress: () => undefined };

beforeEach(() => { vi.mocked(runProcess).mockReset(); });

/** Runs the tool and returns its arguments, read back from the option file if there is one. */
async function receivedArguments(args: string[]): Promise<{ direct: string[]; fromFile?: string[] }> {
  let fromFile: string[] | undefined;
  vi.mocked(runProcess).mockImplementation(async (_command, [first]) => {
    if (first.endsWith('options.json')) fromFile = JSON.parse(await readFile(first.slice(1), 'utf8'));
    return { code: 0, stdout: '', stderr: '' };
  });
  await runMkvTool('mkvpropedit', 'mkvpropedit', args, context);
  return { direct: vi.mocked(runProcess).mock.calls[0][1], fromFile };
}

describe('runMkvTool', () => {
  it('passes short arguments directly', async () => {
    const args = ['C:\\片源.mkv', '--attachment-name', 'a@b.ttf'];
    expect(await receivedArguments(args)).toEqual({ direct: args, fromFile: undefined });
  });

  it.each([
    ['a text begins with @', ['C:\\film.mkv', '--attachment-name', '@字体 "A".ttf']],
    ['the command line would be too long', Array.from({ length: 400 }, (_, index) => `--attachment-description ${index} ${'长'.repeat(80)}`)],
    ['quotation marks make it too long', Array.from({ length: 50 }, () => '"'.repeat(400))],
  ])('uses an option file when %s, and removes it afterwards', async (_reason, args) => {
    const { direct, fromFile } = await receivedArguments(args);
    expect(fromFile).toEqual(args);
    expect(direct).toHaveLength(1);
    expect(direct[0]).toMatch(/^@.*options\.json$/);
    expect(existsSync(direct[0].slice(1))).toBe(false);
  });

  it('replaces half an emoji, which mkvmerge would refuse in an option file', async () => {
    expect((await receivedArguments(['@a', 'x😀'.slice(0, 2), '😀'])).fromFile).toEqual(['@a', 'x\ufffd', '😀']);
  });
});
