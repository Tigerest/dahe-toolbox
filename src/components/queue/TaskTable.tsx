import { Upload } from 'lucide-react';
import { useWorkspaceState } from '../../state/context';
import { currentFeature, isLocked, startBlocker, visibleTasks } from '../../state/selectors';
import { EmptyQueue } from './EmptyQueue';
import { QueueActions } from './QueueActions';
import { QueueToolbar } from './QueueToolbar';
import { TableHeading } from './TableHeading';
import { TaskRow } from './TaskRow';

interface TaskTableProps {
  presentation: 'cards' | 'table';
  isDragging: boolean;
}

export function TaskTable({ presentation, isDragging }: TaskTableProps) {
  const state = useWorkspaceState();
  const tasks = visibleTasks(state);
  const queued = state.tasks.filter((task) => task.status === 'queued');
  const busy = state.tasks.some((task) => isLocked(state, task));
  const blocker = startBlocker(state, queued);
  return (
    <section className={`task-table-shell is-${presentation} ${isDragging ? 'is-dragging' : ''}`} aria-label="任务队列">
      <QueueToolbar busy={busy} blocker={blocker} />
      <QueueActions />
      {queued.length > 0 && blocker && !busy && (
        <div className="queue-blocker" role="status"><span>暂时无法开始</span>{blocker}</div>
      )}
      <div className="table-viewport">
        <TableHeading tasks={tasks} />
        <div className="task-scroll">
          {!tasks.length && <EmptyQueue />}
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              selected={state.selectedIds.has(task.id)}
              locked={isLocked(state, task)}
              resetting={state.resetting}
            />
          ))}
        </div>
      </div>
      {isDragging && (
        <div className="drag-overlay">
          <Upload size={32} />
          <strong>释放鼠标添加到队列</strong>
          <span>使用“{currentFeature(state).name}”的新任务预设 · 不会自动开始</span>
        </div>
      )}
    </section>
  );
}
