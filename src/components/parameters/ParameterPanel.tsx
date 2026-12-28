import { useEffect, useMemo, useRef } from 'react';
import { describeCommand } from '../../../shared/commands/preview';
import { FEATURE_UI } from '../../domain/featureUi';
import type { PanelLayout } from '../../domain/windowSizing';
import { useEditorHeight } from '../../hooks/useEditorHeight';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { panelTarget } from '../../state/selectors';
import { ResourceEditor } from '../resources/ResourceEditor';
import { AdvancedTab } from './AdvancedTab';
import { AudioTab } from './AudioTab';
import { CommandPreview } from './CommandPreview';
import { FilterTab } from './FilterTab';
import { InputTab } from './InputTab';
import { OutputTab } from './OutputTab';
import { PanelHeader } from './PanelHeader';
import { PanelNotices } from './PanelNotices';
import { PanelTabs } from './PanelTabs';
import { PresetChoices } from './PresetChoices';
import { PresetTab } from './PresetTab';
import { ResizeHandle } from './ResizeHandle';
import { SubtitleTab } from './SubtitleTab';
import { useClipboardCopy } from './useClipboardCopy';
import { usePanelView } from './usePanelView';
import { VideoTab } from './VideoTab';

const COLLAPSED_HEIGHT = 90;

/** Edits the selected tasks, or the parameters for new ones when nothing is selected. */
export function ParameterPanel({ onLayoutChange }: { onLayoutChange: (layout: PanelLayout) => void }) {
  const state = useWorkspaceState();
  const { changeParameters, changePreset } = useWorkspaceActions();
  const panelRef = useRef<HTMLElement>(null);

  const target = panelTarget(state);
  const { task, feature, preset, parameters } = target;
  const { guide, layout } = FEATURE_UI[feature.id];
  const readOnly = Boolean(target.restriction);
  const importing = Boolean(task && state.importingIds.has(task.id));

  const { tab, expanded, resourceView, showTab, showResources, toggleExpanded } = usePanelView(target, state.panelRequest);
  const isMkvTool = feature.engine !== 'ffmpeg';
  const showsResources = isMkvTool && tab === 'input';
  const shownResources = showsResources && feature.engine === 'mkvmerge' ? resourceView : 'tracks';

  const editor = useEditorHeight(feature.id);
  const height = expanded ? editor.height : COLLAPSED_HEIGHT;

  const command = useMemo(() => task && describeCommand(task), [task]);
  const clipboard = useClipboardCopy(command);

  const { sequence, reveal } = state.panelRequest;
  useEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [sequence, reveal]);

  useEffect(() => {
    onLayoutChange({ resourceView: shownResources, panelExpanded: expanded, mkvEditor: showsResources });
  }, [shownResources, expanded, showsResources, onLayoutChange]);

  const resize = (nextHeight: number) => {
    editor.resize(nextHeight);
    if (layout !== 'composition') return;
    // The queue sits above the panel in this layout, so the page has to scroll along to keep the handle under the pointer.
    requestAnimationFrame(() => panelRef.current?.closest('.workspace-main')?.scrollBy({ top: nextHeight - editor.height }));
  };

  const editHint = task ? '修改即时保存到所选任务' : '只影响之后添加的文件';
  const editing = { parameters, onChange: changeParameters };

  return (
    <>
      {expanded && (
        <ResizeHandle height={editor.height} minimum={editor.minimum} maximum={editor.maximum} onChange={resize} onReset={editor.reset} />
      )}
      <section
        ref={panelRef}
        data-feature={feature.id}
        style={{ height, flexBasis: height }}
        className={`parameter-panel ${expanded ? '' : 'is-collapsed'} ${shownResources === 'tracks' ? '' : 'is-resource-editor'}`}
      >
        <PanelHeader target={target} />
        <PanelTabs
          featureId={feature.id}
          activeTab={tab}
          expanded={expanded}
          readOnly={readOnly}
          hint={readOnly ? '查看执行参数' : editHint}
          onSelect={showTab}
          onToggle={toggleExpanded}
        />
        {expanded && (
          <div className="parameter-content" key={tab}>
            <PanelNotices target={target} copyFailed={clipboard.failed && tab === 'advanced'} />
            <fieldset className="parameter-fields" disabled={readOnly && !showsResources}>
              {tab === guide.target && feature.presets.length > 1 && !isMkvTool && (
                <PresetChoices feature={feature} activePresetId={preset.id} onSelect={changePreset} />
              )}
              {tab === 'preset' && <PresetTab target={target} onPresetChange={changePreset} onShowSettings={() => showTab(guide.target)} />}
              {tab === 'input' && (isMkvTool
                ? <ResourceEditor target={target} importing={importing} view={shownResources} onViewChange={showResources} />
                : <InputTab target={target} importing={importing} onChange={changeParameters} />)}
              {tab === 'video' && <VideoTab {...editing} />}
              {tab === 'audio' && <AudioTab {...editing} featureId={feature.id} />}
              {tab === 'subtitle' && <SubtitleTab {...editing} />}
              {tab === 'filter' && <FilterTab {...editing} />}
              {tab === 'output' && (
                <OutputTab
                  {...editing}
                  featureId={feature.id}
                  engine={feature.engine}
                  editsTask={Boolean(task)}
                  outputDirectory={task?.outputDirectory ?? state.outputDirectory}
                />
              )}
              {tab === 'advanced' && (
                <AdvancedTab {...editing} isMkvTool={isMkvTool}>
                  <CommandPreview command={command} copied={clipboard.copied} onCopy={() => void clipboard.copy()} />
                </AdvancedTab>
              )}
            </fieldset>
          </div>
        )}
      </section>
    </>
  );
}
