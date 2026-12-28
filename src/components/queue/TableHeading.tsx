import { useEffect, useRef } from 'react';
import type { MediaTask } from '../../../shared/types';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

const COLUMNS = ['状态', '输入文件', '功能 / 预设', '输出文件', '进度', '操作'];

export function TableHeading({ tasks }: { tasks: MediaTask[] }) {
  const { selectedIds } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const checkboxRef = useRef<HTMLInputElement>(null);
  const allSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id));
  const someSelected = tasks.some((task) => selectedIds.has(task.id));

  useEffect(() => {
    if (checkboxRef.current) checkboxRef.current.indeterminate = someSelected && !allSelected;
  }, [someSelected, allSelected]);

  return (
    <div className="table-heading">
      <label className="check-cell">
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={allSelected}
          disabled={!tasks.length}
          onChange={() => actions.toggleVisibleTasks()}
          aria-label="选择当前显示的全部任务"
        />
      </label>
      {COLUMNS.map((label) => <span key={label}>{label}</span>)}
    </div>
  );
}
