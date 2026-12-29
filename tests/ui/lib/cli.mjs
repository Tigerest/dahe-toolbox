/** A mistake in how a tool was called or set up. Printed without a stack trace. */
export class UsageError extends Error {}

export function parseJobs(value) {
  const jobs = Number(value);
  if (!Number.isInteger(jobs) || jobs < 1) throw new UsageError(`--jobs must be a whole number of at least 1, not “${value}”`);
  return jobs;
}

/** Folder name for the results of one run in local time, for example `2026-08-24_10-15-30`. */
export function timestamp() {
  // Two runs that start in the same second must not share their profiles.
  return `${new Date().toLocaleString('sv-SE').replace(' ', '_').replaceAll(':', '-')}_${process.pid}`;
}

/** Runs a command line tool. `main` returns the exit code. */
export async function runCli(main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    const isMisuse = error instanceof UsageError || error.code?.startsWith('ERR_PARSE_ARGS');
    console.error(isMisuse ? error.message : error);
    process.exitCode = 1;
  }
}
