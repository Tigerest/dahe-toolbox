import { ChevronDown, FilePlus2, FolderInput, FolderOutput, RotateCcw, Settings2 } from 'lucide-react';
import type { FeatureDefinition } from '../domain/types';

interface CommandBarProps {
  feature?: FeatureDefinition;
  presetId?: string;
  outputDirectory: string;
  onPresetChange: (presetId: string) => void;
  onSelectFiles: () => void;
  onSelectFolder: () => void;
  onSelectOutput: () => void;
  onResetOutput: () => void;
  onEditDraft: () => void;
}

export function CommandBar({ feature, presetId, outputDirectory, onPresetChange, onSelectFiles, onSelectFolder, onSelectOutput, onResetOutput, onEditDraft }: CommandBarProps) {
  return (
    <section className="command-bar" aria-label="配置新任务">
      <div className="command-topline">
        <div className="command-context">
          <span className="section-step">02</span><strong>配置并添加</strong>
          <label className="preset-select">
            <span>新任务预设</span>
            <select aria-label="新任务预设" value={presetId ?? ''} disabled={!feature} onChange={(event) => onPresetChange(event.target.value)}>
              {feature?.presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" />
          </label>
          <button className="text-button" disabled={!feature} onClick={onEditDraft}><Settings2 size={15} />调整参数</button>
        </div>
        <div className="command-actions">
          <button className="soft-button" onClick={onSelectFolder} disabled={!feature} title="扫描所选文件夹及子文件夹中的媒体"><FolderInput size={16} />添加文件夹</button>
          <button className="primary-button" onClick={onSelectFiles} disabled={!feature}><FilePlus2 size={17} />添加文件</button>
        </div>
      </div>
      <div className="output-location">
        <FolderOutput size={15} /><span>新任务保存到</span>
        <button className="output-path-button" onClick={onSelectOutput} title={outputDirectory || '每个输入文件所在的目录'}>{outputDirectory || '源文件所在目录'}</button>
        <button className="text-button" onClick={onSelectOutput}>更改</button>
        {outputDirectory && <button className="text-button" onClick={onResetOutput} title="恢复为每个源文件所在目录"><RotateCcw size={12} />恢复默认</button>}
        <small>{feature?.groupMode === 'all-inputs-one-task' ? '本次添加的多个文件组成一个任务' : '每个文件创建一个独立任务'} · 也可拖入文件</small>
      </div>
    </section>
  );
}
