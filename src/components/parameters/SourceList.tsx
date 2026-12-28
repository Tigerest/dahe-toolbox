import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { fileNameOf } from '../../../shared/paths';
import type { MediaTask } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';

function ClipActions({ task, index }: { task: MediaTask; index: number }) {
  const { moveSource, removeSource } = useWorkspaceActions();
  const fileName = fileNameOf(task.sources[index]);
  const clipCount = task.sources.length;
  return (
    <>
      <button disabled={index === 0} onClick={() => moveSource(task.id, index, -1)} aria-label={`上移 ${fileName}`} title="向前移动">
        <ArrowUp size={14} />
      </button>
      <button disabled={index === clipCount - 1} onClick={() => moveSource(task.id, index, 1)} aria-label={`下移 ${fileName}`} title="向后移动">
        <ArrowDown size={14} />
      </button>
      <button disabled={clipCount < 2} onClick={() => removeSource(task.id, index)} aria-label={`移除片段 ${fileName}`} title="从合并清单移除">
        <Trash2 size={14} />
      </button>
    </>
  );
}

interface SourceListProps {
  task: MediaTask;
  isMerge: boolean;
  /** Reordering only makes sense for one merge task at a time. */
  editable: boolean;
}

export function SourceList({ task, isMerge, editable }: SourceListProps) {
  return (
    <div className="input-source-list">
      <div className="input-source-heading">
        <strong>{isMerge ? '合并顺序' : '输入文件'} · {task.sources.length} 个</strong>
        <span>{isMerge ? '按下列顺序从上到下连接，使用箭头调整。' : '输入文件保持不变，处理结果写入输出目录。'}</span>
      </div>
      {task.sources.map((source, index) => (
        <div key={source} className="input-source-row">
          <span>{String(index + 1).padStart(2, '0')}</span>
          <b title={source}>{fileNameOf(source)}</b>
          <small title={source}>{source}</small>
          {editable && <ClipActions task={task} index={index} />}
        </div>
      ))}
    </div>
  );
}
