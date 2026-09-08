import { ArrowRight, Clock3, Image, Scissors } from 'lucide-react';
import type { FeatureDefinition, TaskParameters } from '../domain/types';

export function PresetChoices({ feature, presetName, onSelect }: { feature: FeatureDefinition; presetName: string; onSelect: (id: string) => void }) {
  return <div className="feature-preset-choices" aria-label={`${feature.shortName}处理方式`}>
    {feature.presets.map((preset) => <button type="button" className={preset.name === presetName ? 'is-active' : ''} key={preset.id} aria-pressed={preset.name === presetName} onClick={() => onSelect(preset.id)}><strong>{preset.name}</strong><span>{preset.description}</span></button>)}
  </div>;
}

export function TimeEditor({ parameters, imageMode, onChange }: { parameters: TaskParameters; imageMode: boolean; onChange: (patch: Partial<TaskParameters>) => void }) {
  const still = imageMode && parameters.outputFormat === 'jpg';
  return <div className={`time-editor ${imageMode ? 'is-image' : ''}`}>
    <div className="editor-section-heading">{imageMode ? <Image size={18} /> : <Scissors size={18} />}<div><h3>{still ? '选择截图时刻' : imageMode ? '选择动图片段' : '设置截取范围'}</h3><p>{still ? '从视频中导出该时刻的一张 JPEG 图片。' : '时间格式为 时:分:秒.毫秒，例如 00:01:30.500。'}</p></div></div>
    <div className="time-range-fields">
      <label><span>{still ? '截图时间' : '剪辑起点'}</span><div><Clock3 size={17} /><input aria-label="剪辑起点" value={parameters.trimStart} placeholder="00:00:00.000" onChange={(event) => onChange({ trimStart: event.target.value })} /></div><small>留空从 00:00:00 开始</small></label>
      {!still && <><ArrowRight className="time-range-arrow" size={20} /><label><span>剪辑终点</span><div><Clock3 size={17} /><input aria-label="剪辑终点" value={parameters.trimEnd} placeholder="保持到结尾" onChange={(event) => onChange({ trimEnd: event.target.value })} /></div><small>填写源视频中的结束时刻</small></label></>}
    </div>
    {imageMode ? <div className="image-export-options">
      <label>输出尺寸<select aria-label="输出尺寸" value={parameters.resolution} onChange={(event) => onChange({ resolution: event.target.value })}>{[['source', '保持原始'], ['480:-2', '宽度 480 px'], ['720:-2', '宽度 720 px'], ['1280:720', '1280 × 720'], ['1920:1080', '1920 × 1080']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><small>宽度选项保持原始宽高比。</small></label>
      {!still && <label>动图帧率<select aria-label="动图帧率" value={parameters.framerate} onChange={(event) => onChange({ framerate: event.target.value })}>{['8', '10', '12', '15', '20', '24', '30', 'source'].map((value) => <option key={value} value={value}>{value === 'source' ? '跟随源文件' : `${value} fps`}</option>)}</select><small>帧率越高越流畅，文件也越大。</small></label>}
    </div> : <div className="time-editor-note"><strong>{parameters.videoCodec === 'copy' ? '关键帧快速剪切' : '重新编码剪切'}</strong><span>{parameters.videoCodec === 'copy' ? '保持原始画质；实际切点可能移动到附近关键帧。' : '按设置的起止位置重新编码，处理时间更长。'}</span></div>}
  </div>;
}
