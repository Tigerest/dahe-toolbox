import { FolderOpen, Play, RotateCcw, Trash2 } from 'lucide-react';
import { countByStatus, isRetryable } from '../../domain/queue';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { isEditable, isLocked, selectedTasks, startBlocker } from '../../state/selectors';

export function QueueActions() {
  const { selectedIds, tasks } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const { completed } = countByStatus(tasks);
  return (
    <div className="queue-actions">
      {selectedIds.size
        ? <SelectionActions />
        : <span className="queue-selection-hint">点击任务查看参数 · 勾选后可批量操作</span>}
      <button
        className="text-button clear-completed"
        onClick={() => actions.clearCompleted()}
        disabled={!completed}
        title="仅移除已完成的任务记录，保留输出文件"
      >
        清理已完成{completed ? ` (${completed})` : ''}
      </button>
    </div>
  );
}

function SelectionActions() {
  const state = useWorkspaceState();
  const actions = useWorkspaceActions();
  const selected = selectedTasks(state);
  const unlocked = selected.filter((task) => !isLocked(state, task));
  const queued = selected.filter((task) => task.status === 'queued');
  const retryCount = unlocked.filter(isRetryable).length;
  const completedCount = unlocked.filter((task) => task.status === 'completed').length;
  const blocker = startBlocker(state, queued);
  return (
    <>
      <span className="selection-count">已选 {selected.length} 项</span>
      <button className="text-button" onClick={() => actions.editDraft()}>取消选择</button>
      <button
        className="text-button"
        disabled={!!blocker}
        onClick={() => void actions.start(true)}
        title={blocker || '仅执行选中的等待任务'}
      >
        <Play size={13} />开始所选 ({queued.length})
      </button>
      <button
        className="text-button"
        onClick={() => void actions.changeOutputDirectory()}
        disabled={!selected.every((task) => isEditable(state, task))}
      >
        <FolderOpen size={13} />更改输出目录
      </button>
      <button className="text-button" onClick={() => actions.retryTasks()} disabled={!retryCount}>
        <RotateCcw size={13} />重新排队 ({retryCount})
      </button>
      <button
        className="text-button"
        disabled={!completedCount || state.resetting}
        onClick={() => void actions.resetCompleted()}
        title="保留参数，重置为等待状态并生成新输出文件名"
      >
        <RotateCcw size={13} />重置已完成 ({completedCount})
      </button>
      <button className="text-button danger-icon" onClick={() => actions.removeSelected()} disabled={!unlocked.length}>
        <Trash2 size={13} />移除所选
      </button>
    </>
  );
}
