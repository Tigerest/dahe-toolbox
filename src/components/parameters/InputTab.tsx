import { Plus } from 'lucide-react';
import type { MediaTask, TaskParameters } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import type { PanelTarget } from '../../state/selectors';
import { SelectField, type SelectOption } from './SelectField';
import { SourceList } from './SourceList';
import { SwitchField } from './SwitchField';
import type { TabProps } from './tabProps';
import { TextField } from './TextField';
import { TimeEditor } from './TimeEditor';

const HARDWARE_DECODING: SelectOption<TaskParameters['hardwareDecode']>[] = [
  { value: 'auto', label: '自动检测' },
  { value: 'off', label: '关闭' },
];

interface MergeNoteProps {
  task?: MediaTask;
  multipleTasks: boolean;
  importing: boolean;
}

function MergeNote({ task, multipleTasks, importing }: MergeNoteProps) {
  const { addSources } = useWorkspaceActions();
  return (
    <div className="merge-workflow-note">
      <div>
        <strong>{task ? `${task.sources.length} 个片段 → 1 个输出视频` : '先添加需要连接的片段'}</strong>
        <p>按上方清单顺序依次播放。所有片段需具有相同的编码、尺寸、帧率和音频参数。</p>
      </div>
      <button
        type="button"
        className="soft-button"
        disabled={!task || multipleTasks || importing}
        onClick={() => task && void addSources(task.id)}
      >
        <Plus size={15} />{importing ? '正在添加…' : '添加片段到此任务'}
      </button>
    </div>
  );
}

function ReadingFields({ parameters, onChange }: TabProps) {
  return (
    <div className="parameter-grid">
      <SelectField
        label="硬件解码"
        description="自动尝试使用显卡解码输入视频；不支持时由核心回退到软件解码。"
        value={parameters.hardwareDecode}
        options={HARDWARE_DECODING}
        onChange={(hardwareDecode) => onChange({ hardwareDecode })}
      />
      <TextField
        label="剪辑起点"
        description="从该时间开始读取，例如 00:01:30.500；留空表示从头开始。"
        value={parameters.trimStart}
        placeholder="00:00:00.000"
        onChange={(trimStart) => onChange({ trimStart })}
      />
      <TextField
        label="剪辑终点"
        description="在该时间停止输出；使用流复制时切点精度取决于关键帧。"
        value={parameters.trimEnd}
        placeholder="保持到结尾"
        onChange={(trimEnd) => onChange({ trimEnd })}
      />
      <SwitchField
        label="保留文件时间"
        description="任务成功后将源文件的修改时间复制到输出文件。"
        checked={parameters.preserveTimestamp}
        onChange={(preserveTimestamp) => onChange({ preserveTimestamp })}
      />
    </div>
  );
}

interface InputTabProps {
  target: PanelTarget;
  importing: boolean;
  onChange: TabProps['onChange'];
}

/** Input files and reading options of FFmpeg features. MKV features show the resource editor instead. */
export function InputTab({ target, importing, onChange }: InputTabProps) {
  const { task, tasks, feature, parameters } = target;
  const multipleTasks = tasks.length > 1;
  const isMerge = feature.id === 'video-merge';
  const picksTime = feature.id === 'lossless-trim' || feature.id === 'gif-image';
  return (
    <>
      {task && <SourceList task={task} isMerge={isMerge} editable={isMerge && !multipleTasks} />}
      {isMerge && <MergeNote task={task} multipleTasks={multipleTasks} importing={importing} />}
      {picksTime && <TimeEditor parameters={parameters} onChange={onChange} imageMode={feature.id === 'gif-image'} />}
      {!isMerge && !picksTime && <ReadingFields parameters={parameters} onChange={onChange} />}
    </>
  );
}
