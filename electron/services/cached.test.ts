import { expect, it } from 'vitest';
import { cached } from './cached';

function countedLoad() {
  let started = 0;
  const load = cached(async () => {
    started += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return started;
  });
  return { load, count: () => started };
}

it('loads once until a refresh is requested', async () => {
  const { load, count } = countedLoad();
  expect(await load()).toBe(1);
  expect(await load()).toBe(1);
  expect(await load(true)).toBe(2);
  expect(await load()).toBe(2);
  expect(count()).toBe(2);
});

it('lets concurrent callers and refreshes share the running load', async () => {
  const { load, count } = countedLoad();
  expect(await Promise.all([load(), load(), load(true)])).toEqual([1, 1, 1]);
  expect(await Promise.all([load(true), load(true), load()])).toEqual([2, 2, 2]);
  expect(count()).toBe(2);
});
