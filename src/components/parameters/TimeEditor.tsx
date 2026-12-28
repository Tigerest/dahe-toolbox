import { ArrowRight, Clock3, Image, Scissors } from 'lucide-react';
import type { TaskParameters } from '../../../shared/types';
import { SelectOptions, type SelectOption } from './SelectField';
import type { TabProps } from './tabProps';

const IMAGE_SIZES: SelectOption[] = [
  { value: 'source', label: '保持原始' },
  { value: '480:-2', label: '宽度 480 px' },
  { value: '720:-2', label: '宽度 720 px' },
  { value: '1280:720', label: '1280 × 720' },
  { value: '1920:1080', label: '1920 × 1080' },
];

const GIF_FRAMERATES: SelectOption[] = [
  ...['8', '10', '12', '15', '20', '24', '30'].map((value) => ({ value, label: `${value} fps` })),
  { value: 'source', label: '跟随源文件' },
];

/** Cuts a clip, picks the part of a video for an animation, or picks the moment of a still image. */
type TimeEditorMode = 'clip' | 'animation' | 'still';

const HEADINGS: Record<TimeEditorMode, { title: string; text: string }> = {
  clip: { title: '设置截取范围', text: '时间格式为 时:分:秒.毫秒，例如 00:01:30.500。' },
  animation: { title: '选择动图片段', text: '时间格式为 时:分:秒.毫秒，例如 00:01:30.500。' },
  still: { title: '选择截图时刻', text: '从视频中导出该时刻的一张 JPEG 图片。' },
};

interface TimeInputProps {
  label: string;
  name: string;
  hint: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}

function TimeInput({ label, name, hint, value, placeholder, onChange }: TimeInputProps) {
  return (
    <label>
      <span>{label}</span>
      <div>
        <Clock3 size={17} />
        <input aria-label={name} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      </div>
      <small>{hint}</small>
    </label>
  );
}

function ImageOptions({ parameters, onChange, animated }: TabProps & { animated: boolean }) {
  return (
    <div className="image-export-options">
      <label>
        输出尺寸
        <select aria-label="输出尺寸" value={parameters.resolution} onChange={(event) => onChange({ resolution: event.target.value })}>
          <SelectOptions options={IMAGE_SIZES} />
        </select>
        <small>宽度选项保持原始宽高比。</small>
      </label>
      {animated && (
        <label>
          动图帧率
          <select aria-label="动图帧率" value={parameters.framerate} onChange={(event) => onChange({ framerate: event.target.value })}>
            <SelectOptions options={GIF_FRAMERATES} />
          </select>
          <small>帧率越高越流畅，文件也越大。</small>
        </label>
      )}
    </div>
  );
}

function CutPrecisionNote({ parameters }: { parameters: TaskParameters }) {
  const streamCopy = parameters.videoCodec === 'copy';
  return (
    <div className="time-editor-note">
      <strong>{streamCopy ? '关键帧快速剪切' : '重新编码剪切'}</strong>
      <span>{streamCopy ? '保持原始画质；实际切点可能移动到附近关键帧。' : '按设置的起止位置重新编码，处理时间更长。'}</span>
    </div>
  );
}

export function TimeEditor({ parameters, onChange, imageMode }: TabProps & { imageMode: boolean }) {
  const mode: TimeEditorMode = !imageMode ? 'clip' : parameters.outputFormat === 'jpg' ? 'still' : 'animation';
  const { title, text } = HEADINGS[mode];
  return (
    <div className={`time-editor ${imageMode ? 'is-image' : ''}`}>
      <div className="editor-section-heading">
        {imageMode ? <Image size={18} /> : <Scissors size={18} />}
        <div>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
      </div>
      <div className="time-range-fields">
        <TimeInput
          label={mode === 'still' ? '截图时间' : '剪辑起点'}
          name="剪辑起点"
          hint="留空从 00:00:00 开始"
          value={parameters.trimStart}
          placeholder="00:00:00.000"
          onChange={(trimStart) => onChange({ trimStart })}
        />
        {mode !== 'still' && (
          <>
            <ArrowRight className="time-range-arrow" size={20} />
            <TimeInput
              label="剪辑终点"
              name="剪辑终点"
              hint="填写源视频中的结束时刻"
              value={parameters.trimEnd}
              placeholder="保持到结尾"
              onChange={(trimEnd) => onChange({ trimEnd })}
            />
          </>
        )}
      </div>
      {imageMode
        ? <ImageOptions parameters={parameters} onChange={onChange} animated={mode === 'animation'} />
        : <CutPrecisionNote parameters={parameters} />}
    </div>
  );
}
