import { describe, expect, it } from 'vitest';
import { createLimiter } from './limit';

/** Jobs that end when the test says so, with the names of those that have started. */
function controllableJobs() {
  const started: string[] = [];
  const release = new Map<string, () => void>();
  const job = (name: string) => () => new Promise<string>((resolve) => {
    started.push(name);
    release.set(name, () => resolve(name));
  });
  return { started, job, finish: (name: string) => release.get(name)?.() };
}

describe('createLimiter', () => {
  it('starts waiting jobs in order as others finish', async () => {
    const { started, job, finish } = controllableJobs();
    const limit = createLimiter(2);
    const results = ['a', 'b', 'c', 'd'].map((name) => limit(job(name)));
    expect(started).toEqual(['a', 'b']);
    finish('b');
    expect(await results[1]).toBe('b');
    expect(started).toEqual(['a', 'b', 'c']);
    finish('a');
    await results[0];
    expect(started).toEqual(['a', 'b', 'c', 'd']);
    finish('c');
    finish('d');
    expect(await Promise.all(results)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('frees the slot of a job that fails', async () => {
    const limit = createLimiter(1);
    const failed = limit(() => Promise.reject(new Error('broken')));
    const next = limit(() => Promise.resolve('done'));
    await expect(failed).rejects.toThrow('broken');
    expect(await next).toBe('done');
  });
});
