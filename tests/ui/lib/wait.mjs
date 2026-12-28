import { setTimeout as delay } from 'node:timers/promises';

const POLL_MS = 25;

/** An error that waiting longer cannot fix, for example because the app is gone. */
export class UnrecoverableError extends Error {}

/**
 * Polls until `probe` returns something truthy and returns that value. A probe may
 * throw while the page is loading, so other errors only count once the time is up.
 */
export async function waitUntil(description, probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let cause;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
      cause = undefined;
    } catch (error) {
      if (error instanceof UnrecoverableError) throw error;
      cause = error;
    }
    await delay(POLL_MS);
  }
  const reason = cause ? ` (${cause.message})` : '';
  throw new Error(`Timed out after ${timeoutMs / 1000} s waiting for ${description}${reason}`, { cause });
}
