import { ChevronDown, FilePlus2, FolderInput, FolderOutput, Play } from 'lucide-react';
import type { FeatureDefinition } from '../domain/types';

interface CommandBarProps {
  feature?: FeatureDefinition;
  presetId?: string;
  outputDirectory: string;
  taskCount: number;
  canRun: boolean;
  onPresetChange: (presetId: string) => void;
  onSelectFiles: () => void;
  onSelectFolder: () => void;
  onSelectOutput: () => void;
  onStartAll: () => void;
}

export function CommandBar({
  feature,
  presetId,
  outputDirectory,
  taskCount,
  canRun,
  onPresetChange,
  onSelectFiles,
  onSelectFolder,
  onSelectOutput,
  onStartAll,
}: CommandBarProps) {
  return (
    <section className="command-bar">
      <div className="command-context">
        <div className="context-title">
          <span className="context-kicker">当前功能</span>
          <strong>{feature?.name ?? '请先选择功能'}</strong>
        </div>
        <label className={`preset-select ${feature ? '' : 'is-disabled'}`}>
          <span>预设</span>
          <select
            value={presetId ?? ''}
            disabled={!feature}
            onChange={(event) => onPresetChange(event.target.value)}
          >
            {feature?.presets.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.name}</option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </div>

      <div className="command-actions">
        <button type="button" className="soft-button output-button" onClick={onSelectOutput}>
          <FolderOutput size={17} />
          <span className="output-label">
            <small>输出位置</small>
            <b title={outputDirectory}>{outputDirectory || '源文件目录'}</b>
          </span>
        </button>
        <button type="button" className="soft-button" onClick={onSelectFiles} disabled={!feature}>
          <FilePlus2 size={17} /> 添加文件
        </button>
        <button type="button" className="soft-button" onClick={onSelectFolder} disabled={!feature}>
          <FolderInput size={17} /> 添加文件夹
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={!canRun}
          onClick={onStartAll}
          title={!taskCount ? '任务列表为空' : !canRun ? '所需核心尚未就绪' : '开始全部等待中的任务'}
        >
          <Play size={18} fill="currentColor" /> 全部开始
        </button>
      </div>
    </section>
  );
}

