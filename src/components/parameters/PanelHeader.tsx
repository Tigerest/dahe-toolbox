import { ArrowRight } from 'lucide-react';
import { fileNameOf } from '../../../shared/paths';
import { useWorkspaceActions } from '../../state/context';
import type { PanelTarget } from '../../state/selectors';

/** Names what is being edited: the selected tasks, or the parameters of the next files added. */
export function PanelHeader({ target }: { target: PanelTarget }) {
  const { editDraft } = useWorkspaceActions();
  const { task, tasks, feature, restriction } = target;

  if (!task) {
    return (
      <div className="parameter-scope">
        <div><span>新任务参数 · 添加文件时生效</span><strong>{feature.name}</strong></div>
      </div>
    );
  }
  return (
    <div className="parameter-scope is-task">
      <div>
        <span>{`所选任务 · ${tasks.length} 项${restriction ? ' · 只读' : ''}`}</span>
        <strong title={task.sources.join('\n')}>
          {`${task.featureName} · ${fileNameOf(task.sources[0])}${tasks.length > 1 ? ' 等' : ''}`}
        </strong>
      </div>
      <button className="text-button" onClick={() => editDraft()}>返回新任务参数<ArrowRight size={14} /></button>
    </div>
  );
}
