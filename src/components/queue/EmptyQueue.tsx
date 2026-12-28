import { FilePlus2, Search, Upload } from 'lucide-react';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { currentFeature } from '../../state/selectors';

/** Shown when no task is visible: either the filters hide them all or none exist yet. */
export function EmptyQueue() {
  const state = useWorkspaceState();
  return state.tasks.length ? <NoMatches /> : <DropInvitation />;
}

function NoMatches() {
  const actions = useWorkspaceActions();
  return (
    <div className="empty-state">
      <div className="drop-illustration"><Search size={25} /></div>
      <strong>没有符合条件的任务</strong>
      <p>试试其他关键词，或查看全部状态。</p>
      <button className="soft-button" onClick={() => actions.clearFilters()}>清除筛选</button>
    </div>
  );
}

function DropInvitation() {
  const feature = currentFeature(useWorkspaceState());
  const actions = useWorkspaceActions();
  const grouping = feature.groupMode === 'all-inputs-one-task' ? '一次添加的文件会组成一个任务' : '每个文件生成一个任务';
  return (
    <div className="empty-state">
      <div className="drop-illustration"><Upload size={27} /></div>
      <strong>把文件拖到这里，开始处理</strong>
      <p>{feature.name} · {grouping}，添加后不会自动执行。</p>
      <button className="soft-button" onClick={() => void actions.addFiles()}><FilePlus2 size={16} />选择文件</button>
    </div>
  );
}
