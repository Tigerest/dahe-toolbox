import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { WorkspaceContext } from './state/context';
import { createWorkspace } from './state/createWorkspace';
import './styles/index.css';

const workspace = createWorkspace(window.desktopApi);

function Root() {
  useEffect(() => workspace.start(), []);
  return (
    <WorkspaceContext value={workspace}>
      <App />
    </WorkspaceContext>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
