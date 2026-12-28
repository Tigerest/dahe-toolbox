import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { FeatureId } from '../../../shared/types';
import { FEATURE_UI, TAB_LABELS, type ParameterTab } from '../../domain/featureUi';
import { useWorkspaceActions } from '../../state/context';

interface PanelTabsProps {
  featureId: FeatureId;
  activeTab: ParameterTab;
  expanded: boolean;
  readOnly: boolean;
  hint: string;
  onSelect: (tab: ParameterTab) => void;
  onToggle: () => void;
}

export function PanelTabs({ featureId, activeTab, expanded, readOnly, hint, onSelect, onToggle }: PanelTabsProps) {
  const { resetParameters } = useWorkspaceActions();
  const { editorTitle, tabs, inputTabLabel } = FEATURE_UI[featureId];
  const toggleLabel = expanded ? '收起参数区' : '展开参数区';
  return (
    <div className="parameter-tabs">
      <div className="parameter-mode">
        <strong>{editorTitle}</strong>
        <small>{hint}</small>
      </div>
      <div className="tabs-scroll">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab}
            className={activeTab === tab ? 'is-active' : ''}
            aria-pressed={activeTab === tab}
            onClick={() => onSelect(tab)}
          >
            {tab === 'input' && inputTabLabel ? inputTabLabel : TAB_LABELS[tab]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="panel-icon-button"
        onClick={resetParameters}
        disabled={readOnly}
        title="恢复当前预设"
        aria-label="恢复当前预设参数"
      >
        <RotateCcw size={15} />
      </button>
      <button
        type="button"
        className="panel-icon-button"
        onClick={onToggle}
        title={toggleLabel}
        aria-expanded={expanded}
        aria-label={toggleLabel}
      >
        {expanded ? <ChevronDown size={17} /> : <ChevronUp size={17} />}
      </button>
    </div>
  );
}
