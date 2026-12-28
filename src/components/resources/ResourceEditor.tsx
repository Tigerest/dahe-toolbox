import { AlertTriangle, FileArchive, LoaderCircle, RefreshCw } from 'lucide-react';
import type { MediaTask } from '../../../shared/types';
import type { ResourceView } from '../../domain/windowSizing';
import { useWorkspaceActions } from '../../state/context';
import type { PanelTarget } from '../../state/selectors';
import { AttachmentList } from './AttachmentList';
import { ChapterEditor } from './ChapterEditor';
import { ResourceStateNote } from './ResourceStateNote';
import { ResourceTabs } from './ResourceTabs';
import { TrackDropOverlay } from './TrackDropOverlay';
import { TrackList } from './TrackList';
import { useTrackDrop } from './useTrackDrop';

interface ResourceFieldsProps {
  task: MediaTask;
  readOnly: boolean;
  importing: boolean;
  view: ResourceView;
  onViewChange: (view: ResourceView) => void;
}

function ResourceFields({ task, readOnly, importing, view, onViewChange }: ResourceFieldsProps) {
  const { addSources } = useWorkspaceActions();
  const isExtraction = task.engine === 'mkvextract';
  const { isDragging, dropTarget } = useTrackDrop(readOnly || importing, (paths) => void addSources(task.id, paths));
  const acceptsTracks = !isExtraction && view === 'tracks';
  const showsDrop = acceptsTracks && isDragging;

  return (
    <div
      className={`track-inspector resource-view-${view} ${showsDrop ? 'is-track-drop-target' : ''}`}
      {...(acceptsTracks ? dropTarget : undefined)}
    >
      {showsDrop && <TrackDropOverlay status={task.status} readOnly={readOnly} importing={importing} />}
      {!isExtraction && <ResourceTabs task={task} view={view} onViewChange={onViewChange} />}
      <fieldset className="resource-fields" disabled={readOnly}>
        {view === 'tracks' && <TrackList task={task} readOnly={readOnly} importing={importing} />}
        {view === 'attachments' && <AttachmentList task={task} />}
        {view === 'chapters' && <ChapterEditor task={task} />}
      </fieldset>
    </div>
  );
}

interface ResourceEditorProps extends Omit<ResourceFieldsProps, 'task' | 'readOnly'> {
  target: PanelTarget;
}

/** Tracks, attachments and chapters of the one selected MKV task. */
export function ResourceEditor({ target, ...fields }: ResourceEditorProps) {
  const { inspectTask } = useWorkspaceActions();
  const { task, tasks } = target;
  const readOnly = Boolean(target.restriction);

  if (tasks.length > 1) {
    return (
      <ResourceStateNote
        icon={FileArchive}
        title="请只选择一个 MKV 任务"
        text="轨道、附件和章节结构因文件而异，资源编辑不会批量套用到不同文件。"
      />
    );
  }
  if (!task) {
    return (
      <ResourceStateNote
        icon={FileArchive}
        title="导入文件后显示 MKV 结构"
        text="内置 MKVToolNix 会读取轨道、附件内容信息和完整章节树。"
      />
    );
  }
  if (task.inspectionStatus === 'loading' || task.inspectionStatus === 'idle') {
    return (
      <ResourceStateNote
        icon={LoaderCircle}
        tone="is-loading"
        title="正在读取容器资源"
        text="分析轨道、附件与章节，不会修改源文件。"
      />
    );
  }
  if (task.inspectionStatus === 'error') {
    return (
      <ResourceStateNote icon={AlertTriangle} tone="is-error" title="容器读取失败" text={task.inspectionError || '无法识别媒体文件。'}>
        <button type="button" disabled={readOnly} onClick={() => void inspectTask(task.id)}><RefreshCw size={14} />重试</button>
      </ResourceStateNote>
    );
  }
  return <ResourceFields key={task.id} task={task} readOnly={readOnly} {...fields} />;
}
