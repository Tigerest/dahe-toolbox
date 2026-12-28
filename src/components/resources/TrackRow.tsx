import { AudioLines, Captions, Check, FileBox, RefreshCw, Trash2, Video, type LucideIcon } from 'lucide-react';
import { LIMITS } from '../../../shared/limits';
import { fileNameOf } from '../../../shared/paths';
import type { MediaTrackType, MkvTrackOption } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import { FlagButton } from './FlagButton';
import { LabeledInput } from './LabeledInput';

const TRACK_TYPES: Record<MediaTrackType, { label: string; icon: LucideIcon }> = {
  video: { label: '视频', icon: Video },
  audio: { label: '音频', icon: AudioLines },
  subtitles: { label: '字幕', icon: Captions },
  buttons: { label: '按钮', icon: FileBox },
  unknown: { label: '其他', icon: FileBox },
};

function technicalSummary(track: MkvTrackOption): string {
  if (track.type === 'video') return track.displayDimensions || track.pixelDimensions || '分辨率未知';
  if (track.type !== 'audio') return track.codecId || '字幕格式未知';
  const known = [
    track.audioChannels ? `${track.audioChannels} 声道` : '',
    track.audioSamplingFrequency ? `${track.audioSamplingFrequency} Hz` : '',
  ].filter(Boolean);
  return known.join(' · ') || '音频参数未知';
}

interface TrackEditorProps {
  track: MkvTrackOption;
  onChange: (patch: Partial<MkvTrackOption>) => void;
}

function TrackCheck({ track, isExtraction, onChange }: TrackEditorProps & { isExtraction: boolean }) {
  return (
    <label className="track-check" title={isExtraction ? '决定是否提取这条轨道' : '决定是否写入新 MKV'}>
      <input
        type="checkbox"
        aria-label={`${isExtraction ? '提取' : '保留'} ${TRACK_TYPES[track.type].label}轨道 ${track.key}`}
        checked={track.selected}
        onChange={(event) => onChange({ selected: event.target.checked })}
      />
      <span>{track.selected && <Check size={17} />}</span>
    </label>
  );
}

function TrackIdentity({ track, isExtraction }: { track: MkvTrackOption; isExtraction: boolean }) {
  const { label, icon: Icon } = TRACK_TYPES[track.type];
  return (
    <div className="track-identity">
      <b><Icon size={16} />#{track.id} {label}{!track.selected && !isExtraction && <em>已移除</em>}</b>
      <span title={track.codecId}>{track.codec || track.codecId || '未知编码'}</span>
      <small>{technicalSummary(track)}</small>
    </div>
  );
}

function ExtractedFile({ outputPath }: { outputPath?: string }) {
  return (
    <div className="track-output" title={outputPath}>
      <small>输出文件</small>
      <b>{outputPath ? fileNameOf(outputPath) : '尚未生成路径'}</b>
    </div>
  );
}

function TrackMetadata({ track, onChange }: TrackEditorProps) {
  return (
    <>
      <LabeledInput
        className="track-language"
        title="写入语言元数据，帮助播放器自动选择。"
        label="语言"
        value={track.languageIetf || track.language}
        maxLength={LIMITS.languageTagLength}
        placeholder="und"
        onChange={(language) => onChange({ language, languageIetf: language })}
      />
      <LabeledInput
        className="track-name"
        title="播放器轨道菜单中显示的名称。"
        label="轨道名称"
        value={track.name}
        maxLength={LIMITS.trackNameLength}
        placeholder="未命名"
        onChange={(name) => onChange({ name })}
      />
      <div className="track-flags">
        <FlagButton
          label="默认"
          title="播放器通常优先启用该类型的默认轨道。"
          active={track.defaultTrack}
          onToggle={(defaultTrack) => onChange({ defaultTrack })}
        />
        <FlagButton
          label="强制"
          title="常用于应自动出现的字幕。"
          active={track.forcedTrack}
          onToggle={(forcedTrack) => onChange({ forcedTrack })}
        />
      </div>
      <button
        type="button"
        className={`track-remove-button ${track.selected ? 'danger-icon' : ''}`}
        aria-label={`${track.selected ? '移除' : '恢复'}轨道 ${track.key}`}
        onClick={() => onChange({ selected: !track.selected })}
      >
        {track.selected ? <Trash2 size={13} /> : <RefreshCw size={13} />}
        {track.selected ? '移除' : '恢复'}
      </button>
    </>
  );
}

interface TrackRowProps {
  taskId: string;
  track: MkvTrackOption;
  isExtraction: boolean;
}

export function TrackRow({ taskId, track, isExtraction }: TrackRowProps) {
  const { changeTrack } = useWorkspaceActions();
  const change = (patch: Partial<MkvTrackOption>) => changeTrack(taskId, track.key, patch);
  return (
    <div className={`track-row ${isExtraction ? 'is-extract' : 'is-mux'} ${track.selected ? 'is-selected' : 'is-excluded'}`} role="listitem">
      <TrackCheck track={track} isExtraction={isExtraction} onChange={change} />
      <TrackIdentity track={track} isExtraction={isExtraction} />
      {isExtraction ? <ExtractedFile outputPath={track.outputPath} /> : <TrackMetadata track={track} onChange={change} />}
    </div>
  );
}
