export type ResourceView = 'tracks' | 'attachments' | 'chapters';

/** What the parameter panel currently shows; it decides how much room the window needs. */
export interface PanelLayout {
  resourceView: ResourceView;
  panelExpanded: boolean;
  mkvEditor: boolean;
}

export interface AppLayoutState extends PanelLayout {
  taskCount: number;
  resourceCount: number;
  diagnosticsOpen: boolean;
}

export function preferredWindowSize(state: AppLayoutState): { width: number; height: number } {
  let width = 1340;
  let height = 880;
  if (state.taskCount > 0) height += Math.min(100, state.taskCount * 18);
  if (state.panelExpanded) height += 54;
  if (state.mkvEditor) width = Math.max(width, 1450);
  if (state.resourceView === 'attachments') {
    width = Math.max(width, 1510);
    height += Math.min(90, Math.max(24, state.resourceCount * 10));
  }
  if (state.resourceView === 'chapters') {
    width = Math.max(width, 1560);
    height += Math.min(130, Math.max(48, state.resourceCount * 8));
  }
  if (state.diagnosticsOpen) {
    width = Math.max(width, 1280);
    height = Math.max(height, 920);
  }
  return { width: Math.min(1640, width), height: Math.min(1040, height) };
}
