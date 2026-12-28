/** Runs the UI scenarios against real copies of the app. See `--help`. */
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { locateBuild, PROJECT_ROOT } from './lib/build.mjs';
import { parseJobs, runCli, timestamp, UsageError } from './lib/cli.mjs';
import { createMedia } from './lib/media.mjs';
import { runInParallel } from './lib/parallel.mjs';
import { runScenario } from './lib/scenario.mjs';

const USAGE = `Usage: node tests/ui/run.mjs [options]

  --app <folder or .exe>  Build to test. Default: this project, which must be built.
  --only <name>           Run one scenario. Can be repeated.
  --jobs <number>         Scenarios to run at the same time. Default: 4.
                          Use 1 for a portable .exe: all its copies unpack to the same folder.`;

async function loadScenarios(only) {
  const names = (await readdir(path.join(import.meta.dirname, 'scenarios'))).map((file) => path.parse(file).name);
  const unknown = only.filter((name) => !names.includes(name));
  if (unknown.length) throw new UsageError(`Unknown scenario: ${unknown.join(', ')}. Available: ${names.join(', ')}`);
  return Promise.all((only.length ? only : names).map(async (name) => {
    const { default: scenario } = await import(`./scenarios/${name}.mjs`);
    return { name, ...scenario };
  }));
}

function printCheck(scenario, { title, milliseconds, error, directory }) {
  const line = `${scenario.name.padEnd(14)} ${title}`;
  if (error) console.log(`FAIL ${line}\n\n${error.message}\n\nScreenshot, page text and log: ${directory}\n`);
  else console.log(`ok   ${line} (${milliseconds} ms)`);
}

runCli(async () => {
  const { values: options } = parseArgs({
    options: {
      app: { type: 'string', default: PROJECT_ROOT },
      only: { type: 'string', multiple: true, default: [] },
      jobs: { type: 'string', default: '4' },
      help: { type: 'boolean', default: false },
    },
  });
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  const startedAt = Date.now();
  const jobs = parseJobs(options.jobs);
  const scenarios = await loadScenarios(options.only);
  const build = locateBuild(options.app);
  const output = path.join(PROJECT_ROOT, '.artifacts/ui', timestamp());
  const media = path.join(output, 'media');
  console.log(`Testing ${build.root}\n`);
  await createMedia(media, build.engines);

  let checks = 0;
  const results = await runInParallel(jobs, scenarios, (scenario) => runScenario({
    scenario,
    build,
    media,
    directory: path.join(output, scenario.name),
    report: (result) => {
      checks += 1;
      printCheck(scenario, result);
    },
  }));

  const failed = results.filter((passed) => !passed).length;
  const outcome = failed
    ? `Scenarios failed: ${failed} of ${results.length}`
    : `All ${checks} checks passed. Scenarios: ${results.length}`;
  console.log(`\n${outcome}, time: ${((Date.now() - startedAt) / 1000).toFixed(1)} s\nScreenshots: ${output}`);
  return failed ? 1 : 0;
});
