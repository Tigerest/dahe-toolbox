import { Copy, FolderOpen, PlayCircle, Square, Trash2 } from 'lucide-react';
import type { FeatureDefinition, MediaTask, TaskStatus } from '../domain/types';
import { selectedTrackCount } from '../domain/mkv';
import { filenameOf } from '../domain/taskFactory';

const statusLabels: Record<TaskStatus, string> = {
  queued: '等待中',
  running: '处理中',
  paused: '已暂停',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
};

interface TaskTableProps {
  tasks: MediaTask[];
  selectedIds: Set<string>;
  activeFeature?: FeatureDefinition;
  isDragging: boolean;
  onToggle: (id: string, additive: boolean) => void;
  onToggleAll: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onPreview: (id: string) => void;
  onShowOutput: (id: string) => void;
  onCancel: (id: string) => void;
}

export function TaskTable({
  tasks,
  selectedIds,
  activeFeature,
  isDragging,
  onToggle,
  onToggleAll,
  onDelete,
  onDuplicate,
  onPreview,
  onShowOutput,
  onCancel,
}: TaskTableProps) {
  const allSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id));
  const queueIsRunning = tasks.some((task) => task.status === 'running');

  return (
    <section className={`task-table-shell ${isDragging ? 'is-dragging' : ''}`}>
      <div className="table-heading">
        <label className="check-cell">
          <input type="checkbox" checked={allSelected} onChange={onToggleAll} aria-label="选择全部任务" />
        </label>
        <span>状态</span>
        <span>输入文件</span>
        <span>处理方案</span>
        <span>输出文件</span>
        <span>进度</span>
        <span>操作</span>
      </div>

      <div className="task-scroll">
        {!tasks.length && (
          <div className="empty-state">
            <div className="drop-illustration">
              <span className="drop-arrow">↓</span>
            </div>
            {activeFeature ? (
              <>
                <strong>拖入文件，为“{activeFeature.name}”创建任务</strong>
                <p>{activeFeature.description} 文件只会加入队列，不会自动开始。</p>
              </>
            ) : (
              <>
                <strong>请先在上方选择处理功能</strong>
                <p>选定功能与预设后，再将文件拖入这里。</p>
              </>
            )}
          </div>
        )}

        {tasks.map((task) => {
          const selected = selectedIds.has(task.id);
          const p = task.parameters;
          const visibleError = task.error ?? task.inspectionError;
          const summary = task.engine === 'ffmpeg'
            ? `${p.videoCodec} · ${p.audioCodec} · ${p.outputFormat.toUpperCase()}`
            : task.inspectionStatus === 'loading'
              ? `${task.engine} · 正在读取轨道…`
              : task.inspectionStatus === 'error'
                ? `${task.engine} · 轨道读取失败`
                : `${task.engine} · 已选 ${selectedTrackCount(task)} / ${task.trackOptions?.length ?? 0} 条轨道`;
          return (
            <div
              key={task.id}
              className={`task-row ${selected ? 'is-selected' : ''}`}
              onClick={(event) => onToggle(task.id, event.ctrlKey || event.metaKey)}
            >
              <label className="check-cell" onClick={(event) => event.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => onToggle(task.id, true)}
                  aria-label={`选择 ${filenameOf(task.sources[0])}`}
                />
              </label>
              <span className={`status-badge status-${task.status}`}>{statusLabels[task.status]}</span>
              <div className="file-cell">
                <b title={task.sources.join('\n')}>{filenameOf(task.sources[0])}</b>
                <small>{task.sources.length > 1 ? `${task.sources.length} 个输入文件` : task.sources[0]}</small>
              </div>
              <div className="scheme-cell">
                <b>{task.presetName}</b>
                <small title={visibleError}>{visibleError ? `错误：${visibleError}` : summary}</small>
              </div>
              <div className="file-cell">
                <b title={task.outputPath}>{task.engine === 'mkvextract' ? `${selectedTrackCount(task)} 个轨道文件` : filenameOf(task.outputPath)}</b>
                <small>{task.outputDirectory || '源文件目录'}</small>
              </div>
              <div className="row-progress">
                <span><i style={{ width: `${task.progress}%` }} /></span>
                <small>{Math.round(task.progress)}%</small>
              </div>
              <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                <button type="button" onClick={() => onPreview(task.id)} title="使用 mpv 预览"><PlayCircle size={16} /></button>
                <button type="button" onClick={() => onDuplicate(task.id)} title="复制任务"><Copy size={16} /></button>
                <button type="button" onClick={() => onShowOutput(task.id)} title="打开输出位置"><FolderOpen size={16} /></button>
                {task.status === 'running' || (queueIsRunning && task.status === 'queued')
                  ? <button type="button" className="danger-icon" onClick={() => onCancel(task.id)} title="取消任务"><Square size={15} fill="currentColor" /></button>
                  : <button type="button" className="danger-icon" onClick={() => onDelete(task.id)} title="删除任务"><Trash2 size={16} /></button>}
              </div>
            </div>
          );
        })}
      </div>

      {isDragging && (
        <div className="drag-overlay">
          <strong>释放鼠标创建任务</strong>
          <span>{activeFeature ? `使用“${activeFeature.name}”当前预设` : '请先选择功能'}</span>
        </div>
      )}
    </section>
  );
}
