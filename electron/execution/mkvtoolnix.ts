import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runProcess } from '../process/runProcess';
import { withTemporaryDirectory } from '../process/temporaryDirectory';
import { assertSucceeded } from './errors';
import type { JobContext } from './job';
import { createPercentReader } from './progress';

/** Exit code 1 means "finished with warnings". An extraction with warnings may be incomplete, so it counts as failed. */
const SUCCESS_CODES = {
  mkvmerge: [0, 1],
  mkvpropedit: [0, 1],
  mkvextract: [0],
};

/** mkvmerge ends with this line. Windows also gives a program that was ended from outside the exit code 1. */
const FILE_IS_COMPLETE = /^Multiplexing took /m;

/** Windows accepts 32,767 characters. */
const MAX_COMMAND_LENGTH = 30_000;
/** A space and the quotation marks around the argument. */
const SEPARATOR_LENGTH = 3;

/** Node writes a backslash before each of these. */
function escapedLength(arg: string): number {
  return arg.length + (arg.match(/["\\]/g)?.length ?? 0);
}

/** These programs take a text that begins with `@` for the name of an option file. */
function needsOptionFile(args: string[]): boolean {
  return args.some((arg) => arg.startsWith('@'))
    || args.reduce((length, arg) => length + escapedLength(arg) + SEPARATOR_LENGTH, 0) > MAX_COMMAND_LENGTH;
}

/** JSON can hold half an emoji, left over from a shortened name, but mkvmerge refuses the file. */
function withoutLoneSurrogates(text: string): string {
  return text.replace(/\p{Surrogate}/gu, '\ufffd');
}

/** Hands over the arguments directly, or in a JSON file where every text is taken literally and may be of any length. */
async function withArguments<Value>(args: string[], use: (args: string[]) => Promise<Value>): Promise<Value> {
  if (!needsOptionFile(args)) return use(args);
  return withTemporaryDirectory(async (directory) => {
    const optionFilePath = path.join(directory, 'options.json');
    await writeFile(optionFilePath, JSON.stringify(args.map(withoutLoneSurrogates)), 'utf8');
    return use([`@${optionFilePath}`]);
  });
}

export async function runMkvTool(
  program: keyof typeof SUCCESS_CODES,
  executable: string,
  args: string[],
  { signal, reportProgress }: JobContext,
): Promise<void> {
  const result = await withArguments(args, (accepted) => (
    runProcess(executable, accepted, { signal, onStdout: createPercentReader(reportProgress) })
  ));
  assertSucceeded(result, { program, log: `${result.stdout}\n${result.stderr}`, successCodes: SUCCESS_CODES[program] });
  if (program === 'mkvmerge' && result.code === 1 && !FILE_IS_COMPLETE.test(result.stdout)) throw new Error('mkvmerge 被中断，没有写完输出文件');
}
