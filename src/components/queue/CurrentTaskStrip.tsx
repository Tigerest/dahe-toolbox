import { FileVideo2, Gauge, Square, TimerReset } from 'lucide-react';
import { fileNameOf } from '../../../shared/paths';
import { formatEta } from '../../domain/format';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

/** Progress of the running task; absent while nothing runs. */
export function CurrentTaskStrip() {
  const { tasks } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const task = tasks.find((item) => item.status === 'running');
  if (!task) return null;
  return (
    <section className="current-strip">
      <div className="current-icon"><FileVideo2 size={20} /></div>
      <div className="current-main">
        <div className="current-title-row">
          <strong title={task.sources[0]}>{fileNameOf(task.sources[0])}</strong>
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
      <button type="button" className="current-cancel" onClick={() => void actions.cancelTask(task.id)} title="取消当前任务">
        <Square size={13} fill="currentColor" /> 取消
      </button>
    </section>
  );
}
