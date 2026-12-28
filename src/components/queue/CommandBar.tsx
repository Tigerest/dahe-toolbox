import { ChevronDown, FilePlus2, FolderInput, FolderOutput, RotateCcw, Settings2 } from 'lucide-react';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { currentFeature, currentPreset } from '../../state/selectors';

/** Defaults for the next files added, and the buttons that add them. */
export function CommandBar() {
  const state = useWorkspaceState();
  const actions = useWorkspaceActions();
  const feature = currentFeature(state);
  return (
    <section className="command-bar" aria-label="配置新任务">
      <div className="command-topline">
        <div className="command-context">
          <span className="section-step">02</span><strong>配置并添加</strong>
          <label className="preset-select">
            <span>新任务预设</span>
            <select
              aria-label="新任务预设"
              value={currentPreset(state).id}
              onChange={(event) => actions.changeDraftPreset(event.target.value)}
            >
              {feature.presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
          <button className="text-button" onClick={() => actions.editDraft()}><Settings2 size={15} />调整参数</button>
        </div>
        <div className="command-actions">
          <button className="soft-button" onClick={() => void actions.addFolder()} title="扫描所选文件夹及子文件夹中的媒体">
            <FolderInput size={16} />添加文件夹
          </button>
          <button className="primary-button" onClick={() => void actions.addFiles()}><FilePlus2 size={17} />添加文件</button>
        </div>
      </div>
      <OutputLocation grouped={feature.groupMode === 'all-inputs-one-task'} />
    </section>
  );
}

function OutputLocation({ grouped }: { grouped: boolean }) {
  const { outputDirectory } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const choose = () => void actions.chooseOutputDirectory();
  return (
    <div className="output-location">
      <FolderOutput size={15} /><span>新任务保存到</span>
      <button className="output-path-button" onClick={choose} title={outputDirectory || '每个输入文件所在的目录'}>
        {outputDirectory || '源文件所在目录'}
      </button>
      <button className="text-button" onClick={choose}>更改</button>
      {outputDirectory && (
        <button className="text-button" onClick={() => actions.resetOutputDirectory()} title="恢复为每个源文件所在目录">
          <RotateCcw size={12} />恢复默认
        </button>
      )}
      <small>{grouped ? '本次添加的多个文件组成一个任务' : '每个文件创建一个独立任务'} · 也可拖入文件</small>
    </div>
  );
}
