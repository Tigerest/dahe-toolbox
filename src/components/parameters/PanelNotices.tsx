import { Info, RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { taskIssue } from '../../domain/taskIssue';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import type { PanelTarget } from '../../state/selectors';

function RestrictionNotice({ target, restriction }: { target: PanelTarget; restriction: string }) {
  const { submittedIds, resetting } = useWorkspaceState();
  const { resetCompleted } = useWorkspaceActions();
  const completedCount = target.tasks.filter((task) => task.status === 'completed' && !submittedIds.has(task.id)).length;
  const resetLabel = `重置并编辑${completedCount > 1 ? ` (${completedCount})` : ''}`;
  return (
    <div className="parameter-notice completed-edit-notice">
      <Info size={15} />
      <span>{restriction}</span>
      {completedCount > 0 && (
        <button className="soft-button" disabled={resetting} onClick={() => void resetCompleted()}>
          <RotateCcw size={14} />{resetting ? '正在检查输出文件…' : resetLabel}
        </button>
      )}
    </div>
  );
}

function IssueNotice({ target }: { target: PanelTarget }) {
  const { tasks } = useWorkspaceState();
  const { task } = target;
  const issue = useMemo(
    () => task && (task.error ?? taskIssue(task, tasks.filter((item) => item.status === 'queued'), tasks)),
    [task, tasks],
  );
  if (!issue) return null;
  return <div className="parameter-notice is-warning" role="status"><Info size={15} /><span>{issue}</span></div>;
}

/** What the user should know before editing: why it is read-only, how far it reaches, what blocks the task. */
export function PanelNotices({ target, copyFailed }: { target: PanelTarget; copyFailed: boolean }) {
  const { restriction, tasks } = target;
  return (
    <>
      {restriction && <RestrictionNotice target={target} restriction={restriction} />}
      {!restriction && tasks.length > 1 && (
        <div className="parameter-notice"><Info size={15} />显示第一个所选任务的参数；只把你修改的字段应用到全部所选任务。</div>
      )}
      <IssueNotice target={target} />
      {copyFailed && <div className="parameter-notice">复制失败，请选中下方命令手动复制。</div>}
    </>
  );
}
