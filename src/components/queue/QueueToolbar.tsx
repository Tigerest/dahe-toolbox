import { ListFilter, Play, Search, X } from 'lucide-react';
import type { TaskStatus } from '../../../shared/types';
import { STATUS_LABELS, countByStatus, type TaskFilter } from '../../domain/queue';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

const FILTER_ORDER: TaskStatus[] = ['queued', 'running', 'completed', 'failed', 'cancelled', 'paused'];

interface QueueToolbarProps {
  busy: boolean;
  /** Why the queue cannot start, if it cannot. */
  blocker?: string;
}

export function QueueToolbar({ busy, blocker }: QueueToolbarProps) {
  const { filter, query, tasks } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const counts = countByStatus(tasks);
  return (
    <div className="queue-toolbar">
      <div className="queue-title">
        <span className="section-step">03</span><h2>任务队列</h2><span className="count-pill">{tasks.length}</span>
      </div>
      <div className="queue-controls">
        <label className="task-search">
          <Search size={15} />
          <input
            aria-label="搜索任务"
            placeholder="搜索文件、功能或错误"
            value={query}
            onChange={(event) => actions.setQuery(event.target.value)}
          />
          {query && <button onClick={() => actions.setQuery('')} aria-label="清空搜索"><X size={13} /></button>}
        </label>
        <label className="task-filter">
          <ListFilter size={15} />
          <select
            aria-label="筛选任务状态"
            value={filter}
            onChange={(event) => actions.setFilter(event.target.value as TaskFilter)}
          >
            <option value="all">全部状态</option>
            {FILTER_ORDER.map((status) => (
              <option key={status} value={status}>{STATUS_LABELS[status]} ({counts[status]})</option>
            ))}
          </select>
        </label>
        <button
          className="primary-button queue-start"
          disabled={!!blocker}
          onClick={() => void actions.start(false)}
          title={blocker || `开始全部 ${counts.queued} 个等待任务`}
        >
          <Play size={15} fill="currentColor" />
          {busy ? '队列运行中' : `全部开始${counts.queued ? ` (${counts.queued})` : ''}`}
        </button>
      </div>
    </div>
  );
}
