import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Workspace, WorkspaceActions, WorkspaceState } from './types';

export const WorkspaceContext = createContext<Workspace | null>(null);

function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('WorkspaceContext is missing');
  return workspace;
}

export function useWorkspaceState(): WorkspaceState {
  const workspace = useWorkspace();
  return useSyncExternalStore(workspace.subscribe, workspace.getState);
}

/** Actions keep the same identity for the lifetime of the app and are safe to pass to memoised components. */
export function useWorkspaceActions(): WorkspaceActions {
  return useWorkspace().actions;
}
