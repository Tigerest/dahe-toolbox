import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import electronExecutable from 'electron';
import { UsageError } from './cli.mjs';

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '../../..');

const ENGINE_FILES = {
  ffmpeg: 'ffmpeg/ffmpeg.exe',
  ffprobe: 'ffmpeg/ffprobe.exe',
  mkvmerge: 'mkvtoolnix/mkvmerge.exe',
  mkvextract: 'mkvtoolnix/mkvextract.exe',
  mkvpropedit: 'mkvtoolnix/mkvpropedit.exe',
};

function requireFile(file, advice) {
  if (!existsSync(file)) throw new UsageError(`Missing ${file}\n${advice}`);
}

function requireCompiledApp(folder) {
  const manifest = path.join(folder, 'package.json');
  requireFile(manifest, 'Pass a project folder or a packaged .exe.');
  const { main } = JSON.parse(readFileSync(manifest, 'utf8'));
  for (const file of [main, 'dist/index.html']) requireFile(path.join(folder, file), 'Build the app first: npm run build');
}

function engineFolder(root, isPackaged) {
  if (!isPackaged) return path.join(root, 'resources/engines');
  // A portable executable unpacks its engines to a temporary folder. The project has the same ones.
  const installed = path.join(path.dirname(root), 'resources/engines');
  return existsSync(installed) ? installed : path.join(PROJECT_ROOT, 'resources/engines');
}

/** Finds what is needed to start a build: a compiled project folder or a packaged executable. */
export function locateBuild(target) {
  const root = path.resolve(target);
  const isPackaged = root.toLowerCase().endsWith('.exe');
  if (isPackaged) requireFile(root, 'Pass a project folder or a packaged .exe.');
  else requireCompiledApp(root);

  const folder = engineFolder(root, isPackaged);
  const engines = Object.fromEntries(Object.entries(ENGINE_FILES).map(([name, file]) => [name, path.join(folder, file)]));
  for (const file of Object.values(engines)) requireFile(file, 'Download the engines first: powershell -ExecutionPolicy Bypass -File scripts/fetch-engines.ps1');

  return { root, isPackaged, engines, command: isPackaged ? root : electronExecutable, args: isPackaged ? [] : [root] };
}
