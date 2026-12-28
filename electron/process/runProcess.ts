import { spawn, type ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

/** How long a process may take to stop by itself before it is killed. */
const STOP_GRACE_MS = 1500;

export interface ProcessResult {
  /** Null when the process did not exit by itself. */
  code: number | null;
  stdout: string;
  stderr: string;
  /** Set when the process never ran to its own end; `error` then describes the reason. */
  failure?: 'spawn' | 'timeout' | 'aborted';
  error?: string;
}

export interface RunOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Written to stdin on abort so the program can close its files. Without it the process is killed at once. */
  stopInput?: string;
  /** Characters kept per stream. `head` suits structured output, `tail` suits logs that end with the error. */
  capture?: { maxChars: number; keep: 'head' | 'tail' };
  onStdout?: (text: string) => void;
  onStderr?: (text: string) => void;
}

/**
 * Runs a program without a shell and always resolves, so callers decide what an exit
 * code means. Output is decoded across chunk borders: a multi-byte character split
 * between two reads stays intact.
 */
export function runProcess(command: string, args: string[], options: RunOptions = {}): Promise<ProcessResult> {
  const { timeoutMs, signal, stopInput, capture = { maxChars: 64 * 1024, keep: 'tail' } } = options;
  return new Promise((resolve) => {
    const output = { stdout: '', stderr: '' };
    if (signal?.aborted) {
      resolve({ code: null, ...output, failure: 'aborted', error: '已取消' });
      return;
    }

    let child: ChildProcess;
    try {
      child = spawn(command, args, {
        windowsHide: true,
        shell: false,
        stdio: [stopInput === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolve({ code: null, ...output, failure: 'spawn', error: error instanceof Error ? error.message : String(error) });
      return;
    }

    let settled = false;
    let timeout: NodeJS.Timeout | undefined;
    let forceStop: NodeJS.Timeout | undefined;
    const finish = (result: Omit<ProcessResult, 'stdout' | 'stderr'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(forceStop);
      signal?.removeEventListener('abort', stop);
      resolve({ ...output, ...result });
    };
    const stop = () => {
      if (stopInput === undefined || !child.stdin?.writable) {
        child.kill();
        return;
      }
      child.stdin.write(stopInput);
      forceStop = setTimeout(() => child.kill(), STOP_GRACE_MS);
    };

    const collect = (stream: 'stdout' | 'stderr', listener?: (text: string) => void) => {
      const decoder = new StringDecoder('utf8');
      const append = (text: string) => {
        if (!text) return;
        if (capture.keep === 'tail') output[stream] = (output[stream] + text).slice(-capture.maxChars);
        else if (output[stream].length < capture.maxChars) output[stream] += text;
        listener?.(text);
      };
      child[stream]?.on('data', (chunk: Buffer) => append(decoder.write(chunk)));
      return () => append(decoder.end());
    };
    const flushStdout = collect('stdout', options.onStdout);
    const flushStderr = collect('stderr', options.onStderr);

    // The program may exit between the check above and the write; that is not an error worth crashing for.
    child.stdin?.on('error', () => undefined);
    signal?.addEventListener('abort', stop, { once: true });
    if (timeoutMs !== undefined) {
      timeout = setTimeout(() => {
        child.kill();
        finish({ code: null, failure: 'timeout', error: '运行超时' });
      }, timeoutMs);
    }

    child.once('error', (error) => finish({ code: null, failure: 'spawn', error: error.message }));
    // `exit` can precede the last output chunk, especially on busy Windows hosts.
    child.once('close', (code) => {
      flushStdout();
      flushStderr();
      if (signal?.aborted) finish({ code, failure: 'aborted', error: '已取消' });
      else finish({ code });
    });
  });
}
