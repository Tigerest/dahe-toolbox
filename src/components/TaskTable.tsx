import { Copy, FilePlus2, FolderOpen, ListFilter, Play, PlayCircle, RotateCcw, Search, Square, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { FeatureDefinition, MediaTask, TaskStatus } from '../domain/types';
import { selectedTrackCount } from '../domain/mkv';
import { filenameOf } from '../domain/taskFactory';
import type { TaskFilter } from '../domain/workflow';

const statusLabels: Record<TaskStatus, string> = { queued: '等待中', running: '处理中', paused: '已暂停', completed: '已完成', failed: '失败', cancelled: '已取消' };

interface TaskTableProps {
  presentation?: 'cards' | 'table';
  tasks: MediaTask[];
  allTasks: MediaTask[];
  selectedIds: Set<string>;
  submittedIds: Set<string>;
  activeFeature?: FeatureDefinition;
  isDragging: boolean;
  filter: TaskFilter;
  query: string;
  runReason?: string;
  selectedRunReason?: string;
  retryCount: number;
  removableCount: number;
  onFilter: (filter: TaskFilter) => void;
  onQuery: (query: string) => void;
  onToggle: (id: string, additive: boolean) => void;
  onToggleAll: () => void;
  onClearSelection: () => void;
  onDelete: (id: string) => void;
  onDeleteSelected: () => void;
  onClearCompleted: () => void;
  onDuplicate: (id: string) => void;
  onPreview: (id: string) => void;
  onShowOutput: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (ids?: string[]) => void;
  onResetCompleted: (ids?: string[]) => void;
  resettingTasks: boolean;
  onStart: (selectedOnly: boolean) => void;
  onSelectFiles: () => void;
  onSelectedOutput: () => void;
}

export function TaskTable({ presentation = 'table', tasks, allTasks, selectedIds, submittedIds, activeFeature, isDragging, filter, query, runReason, selectedRunReason, retryCount, removableCount, onFilter, onQuery, onToggle, onToggleAll, onClearSelection, onDelete, onDeleteSelected, onClearCompleted, onDuplicate, onPreview, onShowOutput, onCancel, onRetry, onResetCompleted, resettingTasks, onStart, onSelectFiles, onSelectedOutput }: TaskTableProps) {
  const allSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id));
  const checkbox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (checkbox.current) checkbox.current.indeterminate = !allSelected && tasks.some((task) => selectedIds.has(task.id)); }, [allSelected, tasks, selectedIds]);
  const queuedCount = allTasks.filter((task) => task.status === 'queued').length;
  const completedCount = allTasks.filter((task) => task.status === 'completed').length;
  const selectedQueued = allTasks.filter((task) => selectedIds.has(task.id) && task.status === 'queued').length;
  const selectedCompleted = allTasks.filter((task) => selectedIds.has(task.id) && task.status === 'completed' && !submittedIds.has(task.id)).length;
  const busy = submittedIds.size > 0 || allTasks.some((task) => task.status === 'running');

  return (
    <section className={`task-table-shell is-${presentation} ${isDragging ? 'is-dragging' : ''}`} aria-label="任务队列">
      <div className="queue-toolbar">
        <div className="queue-title"><span className="section-step">03</span><h2>任务队列</h2><span className="count-pill">{allTasks.length}</span></div>
        <div className="queue-controls">
          <label className="task-search"><Search size={15} /><input aria-label="搜索任务" placeholder="搜索文件、功能或错误" value={query} onChange={(event) => onQuery(event.target.value)} />{query && <button onClick={() => onQuery('')} aria-label="清空搜索"><X size={13} /></button>}</label>
          <label className="task-filter"><ListFilter size={15} /><select aria-label="筛选任务状态" value={filter} onChange={(event) => onFilter(event.target.value as TaskFilter)}>
            <option value="all">全部状态</option>{(['queued', 'running', 'completed', 'failed', 'cancelled', 'paused'] as const).map((status) => <option key={status} value={status}>{statusLabels[status]} ({allTasks.filter((task) => task.status === status).length})</option>)}
          </select></label>
          <button className="primary-button queue-start" disabled={!!runReason} onClick={() => onStart(false)} title={runReason || `开始全部 ${queuedCount} 个等待任务`}><Play size={15} fill="currentColor" />{busy ? '队列运行中' : `全部开始${queuedCount ? ` (${queuedCount})` : ''}`}</button>
        </div>
      </div>
      <div className="queue-actions">
        {selectedIds.size ? <>
          <span className="selection-count">已选 {selectedIds.size} 项</span>
          <button className="text-button" onClick={onClearSelection}>取消选择</button>
          <button className="text-button" disabled={!!selectedRunReason} onClick={() => onStart(true)} title={selectedRunReason || '仅执行选中的等待任务'}><Play size={13} />开始所选 ({selectedQueued})</button>
          <button className="text-button" onClick={onSelectedOutput} disabled={!removableCount || allTasks.some((task) => selectedIds.has(task.id) && (submittedIds.has(task.id) || task.status === 'running' || task.status === 'completed'))}><FolderOpen size={13} />更改输出目录</button>
          <button className="text-button" onClick={() => onRetry()} disabled={!retryCount}><RotateCcw size={13} />重新排队 ({retryCount})</button>
          <button className="text-button" disabled={!selectedCompleted || resettingTasks} onClick={() => onResetCompleted()} title="保留参数，重置为等待状态并生成新输出文件名"><RotateCcw size={13} />重置已完成 ({selectedCompleted})</button><button className="text-button danger-icon" onClick={onDeleteSelected} disabled={!removableCount}><Trash2 size={13} />移除所选</button>
        </> : <span className="queue-selection-hint">点击任务查看参数 · 勾选后可批量操作</span>}
        <button className="text-button clear-completed" onClick={onClearCompleted} disabled={!completedCount} title="仅移除已完成的任务记录，保留输出文件">清理已完成{completedCount ? ` (${completedCount})` : ''}</button>
      </div>
      {queuedCount > 0 && runReason && !busy && <div className="queue-blocker" role="status"><span>暂时无法开始</span>{runReason}</div>}
      <div className="table-viewport">
      <div className="table-heading">
        <label className="check-cell"><input ref={checkbox} type="checkbox" checked={allSelected} disabled={!tasks.length} onChange={onToggleAll} aria-label="选择当前显示的全部任务" /></label>
        <span>状态</span><span>输入文件</span><span>功能 / 预设</span><span>输出文件</span><span>进度</span><span>操作</span>
      </div>
      <div className="task-scroll">
        {!tasks.length && (
          <div className="empty-state">
            <div className="drop-illustration">{allTasks.length ? <Search size={25} /> : <Upload size={27} />}</div>
            <strong>{allTasks.length ? '没有符合条件的任务' : '把文件拖到这里，开始处理'}</strong>
            <p>{allTasks.length ? '试试其他关键词，或查看全部状态。' : `${activeFeature?.name ?? '媒体处理'} · ${activeFeature?.groupMode === 'all-inputs-one-task' ? '一次添加的文件会组成一个任务' : '每个文件生成一个任务'}，添加后不会自动执行。`}</p>
            {allTasks.length ? <button className="soft-button" onClick={() => { onQuery(''); onFilter('all'); }}>清除筛选</button> : <button className="soft-button" disabled={!activeFeature} onClick={onSelectFiles}><FilePlus2 size={16} />选择文件</button>}
          </div>
        )}
        {tasks.map((task) => {
          const selected = selectedIds.has(task.id);
          const visibleError = task.error ?? task.inspectionError;
          const locked = task.status === 'running' || submittedIds.has(task.id);
          return (
            <div key={task.id} className={`task-row ${selected ? 'is-selected' : ''}`} tabIndex={0} aria-label={`${filenameOf(task.sources[0])}，${statusLabels[task.status]}`} onClick={(event) => onToggle(task.id, event.ctrlKey || event.metaKey)} onKeyDown={(event) => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); onToggle(task.id, event.ctrlKey || event.metaKey); } }}>
              <label className="check-cell" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selected} onChange={() => onToggle(task.id, true)} aria-label={`选择 ${filenameOf(task.sources[0])}`} /></label>
              <span className={`status-badge status-${task.status}`}>{locked && task.status === 'queued' ? '排队执行' : statusLabels[task.status]}</span>
              <div className="file-cell"><b title={task.sources.join('\n')}>{filenameOf(task.sources[0])}{task.sources.length > 1 && <span className="input-count"> +{task.sources.length - 1}</span>}</b><small title={task.sources[0]}>{task.sources[0]}</small></div>
              <div className="scheme-cell"><b>{task.featureName}</b><small className={visibleError ? 'task-error' : ''} title={visibleError || task.presetName}>{visibleError || task.presetName}</small></div>
              <div className="file-cell"><b title={task.outputPath}>{task.engine === 'mkvextract' ? task.inspectionStatus === 'loading' ? '正在读取轨道…' : `${selectedTrackCount(task)} 个轨道文件` : filenameOf(task.outputPath)}</b><small title={task.outputDirectory}>{task.outputDirectory || '源文件目录'}</small></div>
              <div className={`row-progress ${task.status === 'completed' ? 'is-complete' : ''}`}><span><i style={{ width: `${task.progress}%` }} /></span><small>{task.status === 'queued' ? '—' : `${Math.round(task.progress)}%`}</small></div>
              <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                {task.status === 'completed' && !locked && <button className="row-reset-button" disabled={resettingTasks} onClick={() => onResetCompleted([task.id])} title="保留参数并重新编辑；再次导出使用新文件名" aria-label="重置并编辑"><RotateCcw size={14} /><span>重置</span></button>}<button onClick={() => onPreview(task.id)} title="使用 mpv 预览输入" aria-label="预览输入"><PlayCircle size={16} /></button>
                <button onClick={() => onDuplicate(task.id)} title="复制为新任务" aria-label="复制任务"><Copy size={16} /></button>
                <button onClick={() => onShowOutput(task.id)} title="打开输出位置" aria-label="打开输出位置"><FolderOpen size={16} /></button>
                {['failed', 'cancelled', 'paused'].includes(task.status) && <button onClick={() => onRetry([task.id])} title="重新加入等待队列" aria-label="重试任务"><RotateCcw size={16} /></button>}
                {locked ? <button className="danger-icon" onClick={() => onCancel(task.id)} title="取消任务" aria-label="取消任务"><Square size={14} fill="currentColor" /></button> : <button className="danger-icon" onClick={() => onDelete(task.id)} title="移除任务记录，保留文件" aria-label="移除任务"><Trash2 size={16} /></button>}
              </div>
            </div>
          );
        })}
      </div>
      </div>
      {isDragging && <div className="drag-overlay"><Upload size={32} /><strong>释放鼠标添加到队列</strong><span>使用“{activeFeature?.name}”的新任务预设 · 不会自动开始</span></div>}
    </section>
  );
}
