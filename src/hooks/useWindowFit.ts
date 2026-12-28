import { useEffect } from 'react';
import type { MediaTask } from '../../shared/types';
import { countChapters } from '../domain/chapters';
import { preferredWindowSize, type PanelLayout, type ResourceView } from '../domain/windowSizing';
import { useWorkspaceState } from '../state/context';
import { panelTarget } from '../state/selectors';

/** Lets the panel settle before the window moves, so quick changes cause one resize. */
const FIT_DELAY_MS = 90;

function countResources(view: ResourceView, task: MediaTask | undefined): number {
  if (view === 'attachments') return task?.attachmentOptions?.length ?? 0;
  if (view === 'chapters') return countChapters(task?.chapterEditions);
  return task?.trackOptions?.length ?? 0;
}

/** Asks the main process for a window size that suits what is on screen. */
export function useWindowFit(panelLayout: PanelLayout, diagnosticsOpen: boolean): void {
  const state = useWorkspaceState();
  const { hydrated } = state;
  const taskCount = state.tasks.length;
  const resourceCount = countResources(panelLayout.resourceView, panelTarget(state).task);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void window.desktopApi?.fitWindow({
        ...preferredWindowSize({ ...panelLayout, taskCount, resourceCount, diagnosticsOpen }),
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    }, FIT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hydrated, panelLayout, taskCount, resourceCount, diagnosticsOpen]);
}
