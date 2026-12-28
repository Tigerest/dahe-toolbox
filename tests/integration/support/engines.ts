import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe } from 'vitest';
import type { ExecutionTools } from '../../../electron/execution/tools';
import { runProcess } from '../../../electron/process/runProcess';

const bundledFolder = path.resolve(import.meta.dirname, '../../../resources/engines');

/** The executables the packaged app ships with. */
export const ENGINES = {
  ffmpeg: path.join(bundledFolder, 'ffmpeg', 'ffmpeg.exe'),
  ffprobe: path.join(bundledFolder, 'ffmpeg', 'ffprobe.exe'),
  mkvmerge: path.join(bundledFolder, 'mkvtoolnix', 'mkvmerge.exe'),
  mkvextract: path.join(bundledFolder, 'mkvtoolnix', 'mkvextract.exe'),
  mkvpropedit: path.join(bundledFolder, 'mkvtoolnix', 'mkvpropedit.exe'),
} satisfies Required<ExecutionTools>;

const missing = Object.values(ENGINES).filter((file) => !existsSync(file)).map((file) => path.basename(file));

/** Like `describe`, but skips with the reason in its title when an engine was not downloaded. */
export function describeWithEngines(title: string, body: () => void): void {
  if (!missing.length) {
    describe(title, body);
    return;
  }
  const reason = `missing ${missing.join(', ')}: run scripts/fetch-engines.ps1 first`;
  console.warn(`Skipped "${title}": ${reason}`);
  describe.skip(`${title} (${reason})`, body);
}

/** Runs a tool outside the queue, to prepare media or to read a result, and returns what it printed. */
export async function runEngine(engine: keyof typeof ENGINES, args: string[]): Promise<string> {
  const result = await runProcess(ENGINES[engine], args, { timeoutMs: 30_000, capture: { maxChars: 4 * 1024 * 1024, keep: 'head' } });
  if (result.code !== 0) {
    throw new Error([`${engine} ${args.join(' ')}`, result.error ?? `exit code ${result.code}`, result.stderr || result.stdout].join('\n'));
  }
  return result.stdout;
}
