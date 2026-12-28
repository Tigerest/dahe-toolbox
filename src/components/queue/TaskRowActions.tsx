import { Copy, FolderOpen, PlayCircle, RotateCcw, Square, Trash2 } from 'lucide-react';
import type { MediaTask } from '../../../shared/types';
import { isRetryable } from '../../domain/queue';
import { useWorkspaceActions } from '../../state/context';

interface TaskRowActionsProps {
  task: MediaTask;
  locked: boolean;
  resetting: boolean;
}

export function TaskRowActions({ task, locked, resetting }: TaskRowActionsProps) {
  const actions = useWorkspaceActions();
  return (
    <div className="row-actions" onClick={(event) => event.stopPropagation()}>
      {task.status === 'completed' && !locked && (
        <button
          className="row-reset-button"
          disabled={resetting}
          onClick={() => void actions.resetCompleted([task.id])}
          title="保留参数并重新编辑；再次导出使用新文件名"
          aria-label="重置并编辑"
        >
          <RotateCcw size={14} /><span>重置</span>
        </button>
      )}
      <button onClick={() => void actions.previewTask(task.id)} title="使用 mpv 预览输入" aria-label="预览输入">
        <PlayCircle size={16} />
      </button>
      <button onClick={() => actions.duplicateTask(task.id)} title="复制为新任务" aria-label="复制任务">
        <Copy size={16} />
      </button>
      <button onClick={() => void actions.showOutput(task.id)} title="打开输出位置" aria-label="打开输出位置">
        <FolderOpen size={16} />
      </button>
      {isRetryable(task) && (
        <button onClick={() => actions.retryTasks([task.id])} title="重新加入等待队列" aria-label="重试任务">
          <RotateCcw size={16} />
        </button>
      )}
      {locked ? (
        <button className="danger-icon" onClick={() => void actions.cancelTask(task.id)} title="取消任务" aria-label="取消任务">
          <Square size={14} fill="currentColor" />
        </button>
      ) : (
        <button className="danger-icon" onClick={() => actions.removeTasks([task.id])} title="移除任务记录，保留文件" aria-label="移除任务">
          <Trash2 size={16} />
        </button>
      )}
    </div>
  );
}
