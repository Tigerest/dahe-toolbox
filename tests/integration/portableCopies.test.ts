import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import electron from 'electron';
import { expect, it } from 'vitest';
import { useWorkspace } from './support/workspace';

const workspace = useWorkspace();

// Electron takes an .asar file for a folder, so only a run in Electron shows whether a whole copy can be removed.
it('old portable copies are removed in Electron', async () => {
  const program = String(electron);
  const resources = workspace.file('nsc3D4.tmp.abandoned/app/resources');
  await mkdir(resources, { recursive: true });
  await mkdir(workspace.file('nsa1B2.tmp'));
  await copyFile(path.join(path.dirname(program), 'resources', 'default_app.asar'), path.join(resources, 'app.asar'));

  const script = 'require(process.argv[1]).removeAbandonedCopies(process.argv[2])';
  const { stderr } = spawnSync(program, ['-e', script, path.resolve('electron/services/portableCopies.ts'), workspace.file('nsa1B2.tmp/app/app.exe')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true,
  });
  expect(stderr).toBe('');
  expect(await readdir(workspace.file(''))).toEqual(['nsa1B2.tmp']);
});
