import { Upload } from 'lucide-react';
import type { TaskStatus } from '../../../shared/types';

interface TrackDropOverlayProps {
  status: TaskStatus;
  readOnly: boolean;
  importing: boolean;
}

function dropMessage({ status, readOnly, importing }: TrackDropOverlayProps): string {
  if (readOnly) return status === 'completed' ? '先重置任务，即可继续添加轨道' : '当前任务暂时不能编辑';
  return importing ? '正在读取轨道，请稍候' : '松开鼠标，将轨道添加到当前任务';
}

export function TrackDropOverlay(props: TrackDropOverlayProps) {
  return (
    <div className={`track-drop-overlay ${props.readOnly ? 'is-blocked' : ''}`} role="status">
      <Upload size={28} />
      <strong>{dropMessage(props)}</strong>
      <span>支持拖入视频、音频、SRT / ASS 等字幕文件</span>
    </div>
  );
}
