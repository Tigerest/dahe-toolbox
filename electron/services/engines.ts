import { access } from 'node:fs/promises';
import path from 'node:path';
import type { EngineName, EngineStatus } from '../../shared/ipc';
import type { ExecutionTools } from '../execution/tools';
import { runProcess } from '../process/runProcess';
import { cached } from './cached';

interface EngineInfo {
  folder: string;
  versionArgument: string;
}

const ENGINES: Record<EngineName, EngineInfo> = {
  ffmpeg: { folder: 'ffmpeg', versionArgument: '-version' },
  ffprobe: { folder: 'ffmpeg', versionArgument: '-version' },
  mpv: { folder: 'mpv', versionArgument: '--version' },
  mkvmerge: { folder: 'mkvtoolnix', versionArgument: '--version' },
  mkvextract: { folder: 'mkvtoolnix', versionArgument: '--version' },
  mkvpropedit: { folder: 'mkvtoolnix', versionArgument: '--version' },
};

const ENGINE_NAMES = Object.keys(ENGINES) as EngineName[];
const VERSION_TIMEOUT_MS = 4000;
const VERSION_OUTPUT_LIMIT = 32 * 1024;

export interface Engines {
  detect(name: EngineName, refresh?: boolean): Promise<EngineStatus>;
  detectAll(refresh?: boolean): Promise<EngineStatus[]>;
  /** The executable of a working engine. */
  pathOf(name: EngineName): Promise<string | undefined>;
  executionTools(): Promise<ExecutionTools>;
}

async function firstExisting(candidates: string[]): Promise<string | undefined> {
  for (const candidate of candidates) {
    if (await access(candidate).then(() => true, () => false)) return candidate;
  }
  return undefined;
}

function firstLine(value: string): string {
  return value.split(/\r?\n/, 1)[0].trim();
}

/** Finds the engines in `<root>/engines/<folder>` and falls back to the system PATH. Results are kept until a refresh. */
export function createEngines(bundledRoots: string[], run: typeof runProcess = runProcess): Engines {
  const readVersion = async (command: string, name: EngineName): Promise<{ version: string } | { error: string }> => {
    const result = await run(command, [ENGINES[name].versionArgument], {
      timeoutMs: VERSION_TIMEOUT_MS,
      capture: { maxChars: VERSION_OUTPUT_LIMIT, keep: 'head' },
    });
    if (result.failure === 'timeout') return { error: '版本检测超时' };
    if (result.error) return { error: result.error };
    const output = firstLine(result.stdout) || firstLine(result.stderr);
    return result.code === 0 ? { version: output || '已检测到' } : { error: output || `退出码 ${result.code ?? 'unknown'}` };
  };

  const locate = async (name: EngineName): Promise<EngineStatus> => {
    const bundled = await firstExisting(bundledRoots.map((root) => path.join(root, 'engines', ENGINES[name].folder, `${name}.exe`)));
    const command = bundled ?? name;
    const source = bundled ? 'bundled' : 'system';
    const result = await readVersion(command, name);
    if ('version' in result) return { name, state: 'ready', source, path: command, version: result.version };
    return bundled
      ? { name, state: 'error', source, path: command, error: result.error }
      : { name, state: 'missing', error: result.error };
  };

  const detectors = new Map(ENGINE_NAMES.map((name) => [name, cached(() => locate(name))]));
  const detect: Engines['detect'] = (name, refresh) => detectors.get(name)!(refresh);
  const pathOf: Engines['pathOf'] = async (name) => {
    let status = await detect(name);
    // A check can fail once, for example while a virus scanner reads the file. Look again before giving up.
    if (status.state !== 'ready') status = await detect(name, true);
    return status.state === 'ready' ? status.path : undefined;
  };

  return {
    detect,
    detectAll: (refresh) => Promise.all(ENGINE_NAMES.map((name) => detect(name, refresh))),
    pathOf,
    executionTools: async () => {
      const [ffmpeg, ffprobe, mkvmerge, mkvextract, mkvpropedit] = await Promise.all([
        pathOf('ffmpeg'), pathOf('ffprobe'), pathOf('mkvmerge'), pathOf('mkvextract'), pathOf('mkvpropedit'),
      ]);
      return { ffmpeg, ffprobe, mkvmerge, mkvextract, mkvpropedit };
    },
  };
}
