import { memo, type KeyboardEvent } from 'react';
import { fileNameOf } from '../../../shared/paths';
import type { MediaTask } from '../../../shared/types';
import { STATUS_LABELS } from '../../domain/queue';
import { selectedTrackCount } from '../../domain/resources';
import { useWorkspaceActions } from '../../state/context';
import { TaskRowActions } from './TaskRowActions';

interface TaskRowProps {
  task: MediaTask;
  selected: boolean;
  locked: boolean;
  resetting: boolean;
}

function outputLabel(task: MediaTask): string {
  if (task.engine !== 'mkvextract') return fileNameOf(task.outputPath);
  return task.inspectionStatus === 'loading' ? '正在读取轨道…' : `${selectedTrackCount(task)} 个轨道文件`;
}

/** Memoised because progress events arrive many times a second and concern a single task. */
export const TaskRow = memo(function TaskRow({ task, selected, locked, resetting }: TaskRowProps) {
  const actions = useWorkspaceActions();
  const [firstSource] = task.sources;
  const fileName = fileNameOf(firstSource);
  const error = task.error ?? task.inspectionError;
  const waitingInRun = locked && task.status === 'queued';

  const toggleWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    actions.toggleTask(task.id, event.ctrlKey || event.metaKey);
  };

  return (
    <div
      className={`task-row ${selected ? 'is-selected' : ''}`}
      tabIndex={0}
      aria-label={`${fileName}，${STATUS_LABELS[task.status]}`}
      onClick={(event) => actions.toggleTask(task.id, event.ctrlKey || event.metaKey)}
      onKeyDown={toggleWithKeyboard}
    >
      <label className="check-cell" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          checked={selected}
          onChange={() => actions.toggleTask(task.id, true)}
          aria-label={`选择 ${fileName}`}
        />
      </label>
      <span className={`status-badge status-${task.status}`}>{waitingInRun ? '排队执行' : STATUS_LABELS[task.status]}</span>
      <div className="file-cell">
        <b title={task.sources.join('\n')}>
          {fileName}
          {task.sources.length > 1 && <span className="input-count"> +{task.sources.length - 1}</span>}
        </b>
        <small title={firstSource}>{firstSource}</small>
      </div>
      <div className="scheme-cell">
        <b>{task.featureName}</b>
        <small className={error ? 'task-error' : ''} title={error || task.presetName}>{error || task.presetName}</small>
      </div>
      <div className="file-cell">
        <b title={task.outputPath}>{outputLabel(task)}</b>
        <small title={task.outputDirectory}>{task.outputDirectory || '源文件目录'}</small>
      </div>
      <div className={`row-progress ${task.status === 'completed' ? 'is-complete' : ''}`}>
        <span><i style={{ width: `${task.progress}%` }} /></span>
        <small>{task.status === 'queued' ? '—' : `${Math.round(task.progress)}%`}</small>
      </div>
      <TaskRowActions task={task} locked={locked} resetting={resetting} />
    </div>
  );
});
