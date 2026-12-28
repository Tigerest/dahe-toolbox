import { FolderOutput } from 'lucide-react';
import type { FeatureId, TaskEngine } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import { AUDIO_TOOL_FORMATS, audioToolFormatPatch } from './codecs';
import { InfoNote } from './InfoNote';
import { SelectField, type SelectOption } from './SelectField';
import { SwitchField } from './SwitchField';
import type { TabProps } from './tabProps';
import { TextField } from './TextField';

const CONTAINERS = ['mp4', 'mkv', 'mov', 'webm', 'avi', 'source'];

/** Images keep the format of their preset, and only MKV can hold every kind of subtitle. */
function formatOptions(featureId: FeatureId, current: string): SelectOption[] {
  const formats: Partial<Record<FeatureId, string[]>> = {
    'gif-image': [current],
    'audio-tools': AUDIO_TOOL_FORMATS,
    'subtitle-watermark': ['mkv'],
  };
  return (formats[featureId] ?? CONTAINERS).map((value) => ({ value, label: value === 'source' ? '跟随源格式' : value.toUpperCase() }));
}

function MkvOutputFields({ parameters, onChange, engine }: TabProps & { engine: TaskEngine }) {
  return (
    <div className="parameter-grid">
      {engine === 'mkvmerge' && (
        <TextField
          label="MKV 文件名后缀"
          description="添加到第一个输入文件名之后；MKV 封装固定输出 .mkv 容器。"
          value={parameters.outputSuffix}
          placeholder="例如 _muxed"
          onChange={(outputSuffix) => onChange({ outputSuffix })}
        />
      )}
      <SwitchField
        label="允许覆盖"
        description="关闭时遇到同名输出会停止；开启后 MKVToolNix 可以替换已有目标。"
        checked={parameters.overwrite}
        onText="允许覆盖"
        offText="安全模式"
        onChange={(overwrite) => onChange({ overwrite })}
      />
      <SwitchField
        label="保留文件时间"
        description="处理成功后，将源 MKV 的访问时间和修改时间复制到新文件或提取轨道。"
        checked={parameters.preserveTimestamp}
        onChange={(preserveTimestamp) => onChange({ preserveTimestamp })}
      />
      {engine === 'mkvextract' ? (
        <InfoNote title="每条轨道单独输出" text="文件名和扩展名按轨道 ID、语言、名称与编码自动生成，可在“输入 / 轨道”页预览。" />
      ) : (
        <InfoNote title="保持原始编码重新封装" text="mkvmerge 只改容器和轨道元数据，不会重新编码视频、音频或字幕。" />
      )}
    </div>
  );
}

function FfmpegOutputFields({ parameters, onChange, featureId }: TabProps & { featureId: FeatureId }) {
  return (
    <div className="parameter-grid">
      <SelectField
        label="输出格式"
        description="容器决定可容纳的音视频和字幕类型；MKV最灵活，MP4兼容性最好。"
        value={parameters.outputFormat}
        options={formatOptions(featureId, parameters.outputFormat)}
        onChange={(outputFormat) => onChange(featureId === 'audio-tools' ? audioToolFormatPatch(outputFormat) : { outputFormat })}
      />
      <TextField
        label="文件名后缀"
        description="添加到源文件名之后，能够避免与源文件同名。"
        value={parameters.outputSuffix}
        placeholder="例如 _converted"
        onChange={(outputSuffix) => onChange({ outputSuffix })}
      />
      <SwitchField
        label="允许覆盖"
        description="关闭时FFmpeg会在目标已存在时停止，避免误删原文件或已有输出。"
        checked={parameters.overwrite}
        onText="允许覆盖"
        offText="安全模式"
        onChange={(overwrite) => onChange({ overwrite })}
      />
    </div>
  );
}

interface OutputTabProps extends TabProps {
  featureId: FeatureId;
  engine: TaskEngine;
  editsTask: boolean;
  /** Empty means "next to each source file". */
  outputDirectory: string;
}

export function OutputTab({ parameters, onChange, featureId, engine, editsTask, outputDirectory }: OutputTabProps) {
  const { changeOutputDirectory } = useWorkspaceActions();
  return (
    <>
      <div className="panel-output-location">
        <FolderOutput size={18} />
        <div>
          <strong>{editsTask ? '所选任务输出目录' : '新任务输出目录'}</strong>
          <span title={outputDirectory}>{outputDirectory || '源文件所在目录'}</span>
        </div>
        <button className="soft-button" onClick={() => void changeOutputDirectory()}>更改目录</button>
      </div>
      {engine === 'ffmpeg'
        ? <FfmpegOutputFields parameters={parameters} onChange={onChange} featureId={featureId} />
        : <MkvOutputFields parameters={parameters} onChange={onChange} engine={engine} />}
    </>
  );
}
