import { vi } from 'vitest';
import type { DesktopApi } from '../../../shared/ipc';
import { createWorkspace } from '../createWorkspace';
import { createFakeDesktop } from './fakeDesktop';

/** Lets every answered request take effect. Tests that use it run on fake timers. */
export async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

/** A started workspace that finished loading, unless the overrides keep a request pending. */
export async function openWorkspace(overrides: Partial<DesktopApi> = {}) {
  const desktop = createFakeDesktop(overrides);
  const workspace = createWorkspace(desktop);
  const stop = workspace.start();
  await settle();
  return { desktop, stop, actions: workspace.actions, state: workspace.getState };
}
