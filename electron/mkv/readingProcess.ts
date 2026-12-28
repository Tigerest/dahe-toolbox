import { runProcess } from '../process/runProcess';

const TIMEOUT_MS = 15_000;
const MAX_OUTPUT_LENGTH = 4 * 1024 * 1024;
const MAX_ERROR_LENGTH = 2000;

interface Reading {
  program: string;
  timeoutMessage: string;
  failureMessage: string;
  /** mkvmerge also ends with 1 after warnings. */
  successCodes?: number[];
  signal?: AbortSignal;
}

/** Runs a program that only reads the media file, and returns what it printed. */
export async function runReadingProcess(executable: string, args: string[], reading: Reading): Promise<string> {
  const { program, timeoutMessage, failureMessage, successCodes = [0], signal } = reading;
  const { code, stdout, stderr, failure, error } = await runProcess(executable, args, {
    signal,
    timeoutMs: TIMEOUT_MS,
    capture: { maxChars: MAX_OUTPUT_LENGTH, keep: 'head' },
  });
  if (failure === 'timeout') throw new Error(timeoutMessage);
  if (failure === 'spawn') throw new Error(`无法启动 ${program}：${error}`);
  if (failure === 'aborted') throw new Error(error);
  if (code === null || !successCodes.includes(code)) {
    // mkvmerge prints its errors to stdout.
    const reason = stderr.trim() || stdout.split(/\r?\n/).find((line) => line.startsWith('Error:'));
    throw new Error((reason || `${failureMessage}，退出码 ${code ?? 'unknown'}`).slice(0, MAX_ERROR_LENGTH));
  }
  return stdout;
}
