import { Activity } from 'lucide-react';
import { countByStatus } from '../../domain/queue';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

export function StatusBar() {
  const { desktop, removedTasks, saveStatus, tasks } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const counts = countByStatus(tasks);
  return (
    <footer className="status-bar">
      <span><Activity size={13} />任务 {tasks.length}</span>
      <span>等待 {counts.queued}</span>
      <span>完成 {counts.completed}</span>
      <span className="status-spacer" />
      {removedTasks.length > 0 && (
        <button className="text-button" onClick={() => actions.undoRemoval()}>撤销移除 ({removedTasks.length})</button>
      )}
      <span>{desktop ? saveStatus : '浏览器预览 · 本地处理需桌面应用'}</span>
    </footer>
  );
}
