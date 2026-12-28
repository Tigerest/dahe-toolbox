import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runProcess, type RunOptions } from './runProcess';

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return { ...actual, spawn: vi.fn(actual.spawn) };
});

const runScript = (script: string, options?: RunOptions) => runProcess(process.execPath, ['-e', script], options);

/** A child whose events the test sends itself. */
function processFixture() {
  const stdin = Object.assign(new EventEmitter(), { writable: true, write: vi.fn() });
  const child = Object.assign(new EventEmitter(), { stdin, stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
  vi.mocked(spawn).mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);
  return child;
}

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(spawn).mockClear();
});

describe('runProcess', () => {
  it('returns the exit code and both streams of a real program', async () => {
    const script = 'process.stdout.write(process.argv[1]); process.stderr.write("警告"); process.exitCode = 3';
    const result = await runProcess(process.execPath, ['-e', script, 'a "quoted" & <raw> 参数']);
    expect(result).toEqual({ code: 3, stdout: 'a "quoted" & <raw> 参数', stderr: '警告' });
  });

  it('reports a program that cannot be started', async () => {
    const result = await runProcess('Z:/missing/program.exe', []);
    expect(result).toMatchObject({ code: null, failure: 'spawn' });
    expect(result.error).toContain('ENOENT');
  });

  it('keeps characters whose bytes arrive in different chunks', async () => {
    const child = processFixture();
    const heard: string[] = [];
    const result = runProcess('engine', [], { onStdout: (text) => heard.push(text) });
    for (const byte of Buffer.from('进度 😀')) child.stdout.emit('data', Buffer.from([byte]));
    child.emit('close', 0);
    expect((await result).stdout).toBe('进度 😀');
    expect(heard).toEqual(['进', '度', ' ', '😀']);
  });

  it('collects output that arrives after the exit event', async () => {
    const child = processFixture();
    const result = runProcess('engine', []);
    child.emit('exit', 0);
    child.stdout.emit('data', Buffer.from('last words'));
    child.emit('close', 0);
    expect(await result).toEqual({ code: 0, stdout: 'last words', stderr: '' });
  });

  it('limits the kept output to its head or tail', async () => {
    const chunks = ['aaaa', 'bbbb', 'cccc'];
    const capture = async (keep: 'head' | 'tail') => {
      const child = processFixture();
      const result = runProcess('engine', [], { capture: { maxChars: 6, keep } });
      chunks.forEach((chunk) => child.stdout.emit('data', Buffer.from(chunk)));
      child.emit('close', 0);
      return (await result).stdout;
    };
    expect(await capture('tail')).toBe('bbcccc');
    expect(await capture('head')).toBe('aaaabbbb');
  });

  it('kills a program that exceeds its time', async () => {
    const result = await runScript('setInterval(() => undefined, 1000)', { timeoutMs: 100 });
    expect(result).toMatchObject({ code: null, failure: 'timeout' });
  });

  it('does not start when the signal is already aborted', async () => {
    const result = await runProcess('engine', [], { signal: AbortSignal.abort() });
    expect(result.failure).toBe('aborted');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('kills a program without a stop command at once', async () => {
    const controller = new AbortController();
    const result = await runScript('process.stdout.write("ready"); setInterval(() => undefined, 1000)', {
      signal: controller.signal,
      onStdout: () => controller.abort(),
    });
    expect(result).toMatchObject({ failure: 'aborted', stdout: 'ready' });
  });

  it('lets a program end by itself after its stop command', async () => {
    const controller = new AbortController();
    const script = 'process.stdout.write("ready"); process.stdin.on("data", (text) => { process.stdout.write(" got " + String(text).trim()); process.exit(0); })';
    const result = await runScript(script, { signal: controller.signal, stopInput: 'q\n', onStdout: () => controller.abort() });
    expect(result).toMatchObject({ code: 0, failure: 'aborted', stdout: 'ready got q' });
  });

  it('kills a program that ignores its stop command', async () => {
    vi.useFakeTimers();
    const child = processFixture();
    const controller = new AbortController();
    const result = runProcess('engine', [], { signal: controller.signal, stopInput: 'q\n' });
    controller.abort();
    expect(child.stdin.write).toHaveBeenCalledExactlyOnceWith('q\n');
    vi.advanceTimersByTime(1499);
    expect(child.kill).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(child.kill).toHaveBeenCalledOnce();
    child.emit('close', null);
    expect((await result).failure).toBe('aborted');
  });

  it('ignores an abort after the program has ended', async () => {
    const child = processFixture();
    const controller = new AbortController();
    const result = runProcess('engine', [], { signal: controller.signal });
    child.emit('close', 0);
    controller.abort();
    expect(await result).toEqual({ code: 0, stdout: '', stderr: '' });
    expect(child.kill).not.toHaveBeenCalled();
  });
});
