import { CirclePause, FileVideo2, Gauge, Square, TimerReset } from 'lucide-react';
import type { MediaTask } from '../domain/types';
import { filenameOf } from '../domain/taskFactory';

interface CurrentTaskStripProps {
  task?: MediaTask;
  onCancel?: (id: string) => void;
}

function formatEta(seconds?: number): string {
  if (seconds == null) return '等待计算';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = Math.floor(seconds % 60);
  return [hours, minutes, rest].map((item) => String(item).padStart(2, '0')).join(':');
}

export function CurrentTaskStrip({ task, onCancel }: CurrentTaskStripProps) {
  if (!task) {
    return (
      <section className="current-strip is-idle">
        <div className="current-icon"><CirclePause size={20} /></div>
        <div>
          <strong>当前没有正在处理的任务</strong>
          <span>选择功能和预设，然后拖入文件创建任务。</span>
        </div>
      </section>
    );
  }

  return (
    <section className="current-strip">
      <div className="current-icon"><FileVideo2 size={20} /></div>
      <div className="current-main">
        <div className="current-title-row">
          <strong title={task.sources[0]}>{filenameOf(task.sources[0])}</strong>
          <span className="engine-pill">{task.engine}</span>
          <span>{task.presetName}</span>
        </div>
        <div className="progress-track" aria-label={`进度 ${task.progress}%`}>
          <span style={{ width: `${task.progress}%` }} />
        </div>
      </div>
      <div className="current-stat">
        <Gauge size={16} />
        <span><small>处理速度</small><b>{task.speed ?? '等待中'}</b></span>
      </div>
      <div className="current-stat">
        <TimerReset size={16} />
        <span><small>预计剩余</small><b>{formatEta(task.etaSeconds)}</b></span>
      </div>
      <b className="progress-number">{Math.round(task.progress)}%</b>
      {task.status === 'running' && (
        <button type="button" className="current-cancel" onClick={() => onCancel?.(task.id)} title="取消当前任务">
          <Square size={13} fill="currentColor" /> 取消
        </button>
      )}
    </section>
  );
}
