import { ArrowRight, Info } from 'lucide-react';
import type { TaskParameters } from '../../../shared/types';
import { FEATURE_UI } from '../../domain/featureUi';
import type { PanelTarget } from '../../state/selectors';
import { SelectOptions } from './SelectField';

function pictureQuality({ videoCodec, quality }: TaskParameters): string {
  if (videoCodec === 'copy') return '保持原始';
  if (quality <= 20) return '很高';
  return quality <= 25 ? '均衡' : '节省体积';
}

function ImpactCard({ parameters, isMkvTool }: { parameters: TaskParameters; isMkvTool: boolean }) {
  const audioOnly = parameters.videoCodec === 'disable';
  const streamCopy = isMkvTool || parameters.videoCodec === 'copy';
  return (
    <div className="impact-card">
      <span>
        <small>{audioOnly ? '音频编码' : '画质倾向'}</small>
        <b>{audioOnly ? parameters.audioCodec.toUpperCase() : pictureQuality(parameters)}</b>
      </span>
      <span><small>处理方式</small><b>{streamCopy ? '无损流复制' : '重新编码'}</b></span>
      <span><small>输出格式</small><b>{parameters.outputFormat.toUpperCase()}</b></span>
      <span><small>覆盖已有输出</small><b>{parameters.overwrite ? '允许' : '禁止'}</b></span>
    </div>
  );
}

interface PresetTabProps {
  target: PanelTarget;
  onPresetChange: (presetId: string) => void;
  onShowSettings: () => void;
}

export function PresetTab({ target, onPresetChange, onShowSettings }: PresetTabProps) {
  const { task, feature, preset, parameters } = target;
  const { guide } = FEATURE_UI[feature.id];
  return (
    <div className="preset-overview">
      <div className="preset-card primary-preset-card">
        <small>当前预设</small>
        <h3>{task?.presetName ?? preset.name}</h3>
        {task && (
          <label className="task-preset-picker">
            为所选任务更换预设
            <select aria-label="所选任务预设" value={preset.id} onChange={(event) => onPresetChange(event.target.value)}>
              <SelectOptions options={feature.presets.map(({ id, name }) => ({ value: id, label: name }))} />
            </select>
          </label>
        )}
        <p>{preset.description}</p>
        <span>适用范围：{preset.compatibility}</span>
      </div>
      <ImpactCard parameters={parameters} isMkvTool={feature.engine !== 'ffmpeg'} />
      <div className="preset-tip">
        <Info size={18} />
        <div>
          <strong>{guide.steps}</strong>
          <p>{guide.tip}</p>
          <button className="text-button" onClick={onShowSettings}>{guide.action}<ArrowRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
