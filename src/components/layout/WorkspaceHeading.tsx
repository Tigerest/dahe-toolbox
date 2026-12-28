import { ArrowRight, HelpCircle } from 'lucide-react';
import { useState } from 'react';
import { FEATURE_UI } from '../../domain/featureUi';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { currentFeature } from '../../state/selectors';

export function WorkspaceHeading() {
  const feature = currentFeature(useWorkspaceState());
  const actions = useWorkspaceActions();
  const [helpOpen, setHelpOpen] = useState(true);
  const { guide } = FEATURE_UI[feature.id];
  return (
    <>
      <section className="workspace-heading">
        <div><h1>{feature.name}</h1><p>{guide.intro}</p></div>
        <button
          className={`soft-button help-toggle ${helpOpen ? 'is-active' : ''}`}
          onClick={() => setHelpOpen((open) => !open)}
          aria-expanded={helpOpen}
        >
          <HelpCircle size={16} />使用说明
        </button>
      </section>
      {helpOpen && (
        <div className="workflow-guide">
          <div><strong>{guide.steps}</strong><p>{guide.tip}</p></div>
          <button className="text-button" onClick={() => actions.followGuide()}>{guide.action}<ArrowRight size={14} /></button>
        </div>
      )}
    </>
  );
}
