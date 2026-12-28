/** Returns a scheduler that runs at most `maximum` jobs at the same time, in the order they were added. */
export function createLimiter(maximum: number): <Value>(job: () => Promise<Value>) => Promise<Value> {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async (job) => {
    // A finished job hands its slot to the next one directly, so `active` cannot overshoot.
    if (active >= maximum) await new Promise<void>((resolve) => { waiting.push(resolve); });
    else active += 1;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}
