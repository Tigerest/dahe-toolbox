/** Checks that two builds look and behave the same. See `--help`. */
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { locateBuild, PROJECT_ROOT } from './lib/build.mjs';
import { parseJobs, runCli, timestamp, UsageError } from './lib/cli.mjs';
import { createMedia } from './lib/media.mjs';
import { runInParallel } from './lib/parallel.mjs';
import { waitUntil } from './lib/wait.mjs';
import { compareRuns } from './compare/compareRuns.mjs';
import { LANES } from './compare/lanes/index.mjs';
import { formatReport } from './compare/report.mjs';
import { runLane } from './compare/runLane.mjs';

const USAGE = `Usage: node tests/ui/compare.mjs --before <folder> --after <folder> [options]

  --before, --after <folder or .exe>  The two builds.
  --only <name>                       Compare one lane of states. Can be repeated.
  --jobs <number>                     Lanes to run at the same time. Default: 4.

Plays the same steps in both builds with the same files and compares the document,
the computed styles, the picture, the saved workspace and the exported files.
When something differs, the output folder holds all differences as JSON, the pictures
side by side, and the files of both runs, with a "stopped.png" where a lane could not
be played to its end.
Exit code: 0 no differences, 1 differences or an incomplete comparison.`;

function selectLanes(only) {
  const names = LANES.map((lane) => lane.name);
  const unknown = only.filter((name) => !names.includes(name));
  if (unknown.length) throw new UsageError(`Unknown lane: ${unknown.join(', ')}. Available: ${names.join(', ')}`);
  return only.length ? LANES.filter((lane) => only.includes(lane.name)) : LANES;
}

/** Both builds show and save file paths, so they work in the same folder, one after the other. */
async function runBuild({ label, build, lanes, media, output, jobs }) {
  const startedAt = Date.now();
  const work = path.join(output, 'work');
  const results = await runInParallel(jobs, lanes, (lane) => runLane({ lane, build, media, directory: path.join(work, lane.name) }));
  // Windows refuses to rename a folder until every process of the closed apps has let go of it.
  await waitUntil('the closed apps to release their files', () => rename(work, path.join(output, `${label}-files`)).then(() => true));
  const states = results.reduce((sum, result) => sum + result.states.length, 0);
  console.log(`${label.padEnd(7)} ${build.root}\n        ${states} states recorded in ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
  return results;
}

async function saveDifferences({ pictures, ...comparison }, output) {
  await writeFile(path.join(output, 'differences.json'), JSON.stringify(comparison, null, 2));
  const folder = path.join(output, 'different-pictures');
  await mkdir(folder);
  await Promise.all(pictures.map(({ state, sideBySide }) => writeFile(path.join(folder, `${state.replaceAll(':', ' -')}.png`), sideBySide)));
}

runCli(async () => {
  const { values: options } = parseArgs({
    options: {
      before: { type: 'string' },
      after: { type: 'string' },
      only: { type: 'string', multiple: true, default: [] },
      jobs: { type: 'string', default: '4' },
      help: { type: 'boolean', default: false },
    },
  });
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (!options.before || !options.after) throw new UsageError(USAGE);

  const jobs = parseJobs(options.jobs);
  const lanes = selectLanes(options.only);
  const [beforeBuild, afterBuild] = [options.before, options.after].map(locateBuild);
  const output = path.join(PROJECT_ROOT, '.artifacts/ui-compare', timestamp());
  const media = path.join(output, 'media');
  await createMedia(media, beforeBuild.engines);
  const shared = { lanes, media, output, jobs };
  const before = await runBuild({ label: 'before', build: beforeBuild, ...shared });
  const after = await runBuild({ label: 'after', build: afterBuild, ...shared });

  const comparison = compareRuns({ lanes, before, after });
  console.log(`\n${formatReport(comparison)}`);
  if (comparison.isEqual) {
    await rm(output, { recursive: true, force: true, maxRetries: 10 });
    return 0;
  }
  await saveDifferences(comparison, output);
  console.log(`Details: ${output}`);
  return 1;
});
