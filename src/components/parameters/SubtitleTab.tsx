import { ArrowRight } from 'lucide-react';
import type { TaskParameters } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import { InfoNote } from './InfoNote';
import { SelectField, type SelectOption } from './SelectField';
import type { TabProps } from './tabProps';

const SUBTITLE_MODES: SelectOption<TaskParameters['subtitleMode']>[] = [
  { value: 'copy', label: '保留为软字幕' },
  { value: 'burn', label: '烧录到画面（暂未支持）', disabled: true },
  { value: 'disable', label: '不输出字幕' },
];

export function SubtitleTab({ parameters, onChange }: TabProps) {
  const { selectFeature } = useWorkspaceActions();
  return (
    <div className="parameter-grid">
      <SelectField
        label="字幕处理"
        description="软字幕可在播放器中开关；当前版本支持保留或移除字幕，不支持烧录。"
        value={parameters.subtitleMode}
        options={SUBTITLE_MODES}
        onChange={(subtitleMode) => onChange({ subtitleMode })}
      />
      <InfoNote
        title="添加外置字幕或设置轨道语言"
        text="使用 MKV 资源编辑，可追加 SRT、ASS 字幕，设置名称、语言和默认轨道。当前页用于批量保留视频内已有的字幕。"
      >
        <button type="button" className="text-button" onClick={() => selectFeature('mkv-workshop')}>
          打开 MKV 封装编辑<ArrowRight size={14} />
        </button>
      </InfoNote>
    </div>
  );
}
