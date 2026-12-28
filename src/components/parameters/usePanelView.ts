import { useState } from 'react';
import { FEATURE_UI, type ParameterTab } from '../../domain/featureUi';
import type { ResourceView } from '../../domain/windowSizing';
import type { PanelTarget } from '../../state/selectors';
import type { PanelRequest } from '../../state/types';

interface PanelView {
  tab: ParameterTab;
  expanded: boolean;
  resourceView: ResourceView;
}

interface PanelViewControls extends PanelView {
  showTab(tab: ParameterTab): void;
  showResources(view: ResourceView): void;
  toggleExpanded(): void;
}

/**
 * What the panel shows. Editing something else opens that feature's main tab, and
 * a panel request opens the tab it names. Both are applied while rendering, so the
 * previous tab never appears with the new task's content.
 */
export function usePanelView({ task, feature }: PanelTarget, request: PanelRequest): PanelViewControls {
  const { tabs, guide } = FEATURE_UI[feature.id];
  const subject = task?.id ?? feature.id;
  // Nothing is followed before the first render, so it opens the main tab like any other change of subject.
  const [followed, setFollowed] = useState({ subject: '', sequence: 0 });
  const [view, setView] = useState<PanelView>({ tab: guide.target, expanded: true, resourceView: 'tracks' });

  const subjectChanged = followed.subject !== subject;
  const requested = followed.sequence !== request.sequence;
  if (subjectChanged || requested) {
    setFollowed({ subject, sequence: request.sequence });
    setView({
      tab: requested ? request.tab : guide.target,
      expanded: true,
      resourceView: subjectChanged ? 'tracks' : view.resourceView,
    });
  }

  return {
    ...view,
    tab: tabs.includes(view.tab) ? view.tab : guide.target,
    showTab: (tab) => setView((current) => ({ ...current, tab, expanded: true })),
    showResources: (resourceView) => setView((current) => ({ ...current, resourceView })),
    toggleExpanded: () => setView((current) => ({ ...current, expanded: !current.expanded })),
  };
}
