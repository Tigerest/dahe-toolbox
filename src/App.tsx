import { useEffect, useRef, useState } from 'react';
import { EngineDiagnostics } from './components/diagnostics/EngineDiagnostics';
import { FeatureBar } from './components/layout/FeatureBar';
import { StatusBar } from './components/layout/StatusBar';
import { TitleBar } from './components/layout/TitleBar';
import { ToastMessage } from './components/layout/ToastMessage';
import { WorkspaceHeading } from './components/layout/WorkspaceHeading';
import { ParameterPanel } from './components/parameters/ParameterPanel';
import { CommandBar } from './components/queue/CommandBar';
import { CurrentTaskStrip } from './components/queue/CurrentTaskStrip';
import { TaskTable } from './components/queue/TaskTable';
import { FEATURE_UI } from './domain/featureUi';
import type { PanelLayout } from './domain/windowSizing';
import { useFileDrop } from './hooks/useFileDrop';
import { useWindowFit } from './hooks/useWindowFit';
import { useWorkspaceActions, useWorkspaceState } from './state/context';
import { panelTarget } from './state/selectors';

const INITIAL_PANEL_LAYOUT: PanelLayout = { resourceView: 'tracks', panelExpanded: true, mkvEditor: false };

export function App() {
  const state = useWorkspaceState();
  const actions = useWorkspaceActions();
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [panelLayout, setPanelLayout] = useState(INITIAL_PANEL_LAYOUT);
  const { isDragging, dropTarget } = useFileDrop(actions.addPaths);
  const mainRef = useRef<HTMLElement>(null);
  const { featureId, panelRequest } = state;
  const { layout } = FEATURE_UI[panelTarget(state).feature.id];

  useWindowFit(panelLayout, diagnosticsOpen);

  // Choosing a feature requests its tab without revealing the panel: the page starts at the top instead.
  useEffect(() => {
    if (!panelRequest.reveal) mainRef.current?.scrollTo({ top: 0 });
  }, [panelRequest]);

  return (
    <div className="app-shell" {...dropTarget}>
      <TitleBar onOpenDiagnostics={() => setDiagnosticsOpen(true)} />
      <div className="workspace-layout">
        <FeatureBar />
        <main ref={mainRef} className={`workspace-main feature-${featureId}`}>
          <WorkspaceHeading />
          <CommandBar />
          <CurrentTaskStrip />
          <div className={`workbench-layout layout-${layout}`}>
            <TaskTable presentation={layout === 'composition' ? 'table' : 'cards'} isDragging={isDragging} />
            <div className="inspector-workspace">
              <ParameterPanel onLayoutChange={setPanelLayout} />
            </div>
          </div>
        </main>
      </div>
      <StatusBar />
      <ToastMessage />
      {diagnosticsOpen && <EngineDiagnostics onClose={() => setDiagnosticsOpen(false)} />}
    </div>
  );
}
