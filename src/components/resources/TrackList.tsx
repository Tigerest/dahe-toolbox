import { FileArchive, LoaderCircle, Plus, Upload } from 'lucide-react';
import { fileNameOf } from '../../../shared/paths';
import type { MediaSourceInfo, MediaTask, MediaTrackType } from '../../../shared/types';
import { formatDuration } from '../../domain/format';
import { selectedTrackCount } from '../../domain/resources';
import { useWorkspaceActions } from '../../state/context';
import { TrackRow } from './TrackRow';

interface TrackListProps {
  task: MediaTask;
  readOnly: boolean;
  importing: boolean;
}

function ImportToolbar({ task, readOnly, importing }: TrackListProps) {
  const { addSources } = useWorkspaceActions();
  return (
    <div className="resource-toolbar track-import-toolbar">
      <Upload className="track-upload-icon" size={24} />
      <div>
        <strong>拖入视频、音频或字幕，添加轨道</strong>
        <span>{readOnly ? '当前任务为只读；已完成任务可点击“重置并编辑”后继续添加。' : '可拖到整个轨道列表区域，加入当前任务；也可以点击右侧按钮选择文件。'}</span>
      </div>
      <button type="button" disabled={importing} onClick={() => void addSources(task.id)}>
        {importing ? <LoaderCircle size={14} /> : <Plus size={14} />}
        {importing ? '正在读取轨道…' : '添加轨道'}
      </button>
    </div>
  );
}

function ExtractionToolbar() {
  return (
    <div className="resource-toolbar track-import-toolbar is-extraction">
      <div>
        <strong>选择要单独导出的轨道</strong>
        <span>每条选中的轨道生成独立文件，下方可查看文件名。</span>
      </div>
    </div>
  );
}

function BulkSelection({ task, isExtraction }: { task: MediaTask; isExtraction: boolean }) {
  const { selectTracks } = useWorkspaceActions();
  const selectedCount = selectedTrackCount(task);
  const allSelected = selectedCount === (task.trackOptions?.length ?? 0);
  const selectOnly = (type: MediaTrackType) => selectTracks(task.id, (track) => track.type === type);
  return (
    <div className="track-bulk-actions">
      <button type="button" className="text-button" disabled={allSelected} onClick={() => selectTracks(task.id, () => true)}>
        {isExtraction ? '全选轨道' : '保留全部'}
      </button>
      <button type="button" className="text-button" disabled={!selectedCount} onClick={() => selectTracks(task.id, () => false)}>
        {isExtraction ? '清空选择' : '移除全部'}
      </button>
      {isExtraction && (
        <>
          <button type="button" className="text-button" onClick={() => selectOnly('audio')}>仅选音频</button>
          <button type="button" className="text-button" onClick={() => selectOnly('subtitles')}>仅选字幕</button>
        </>
      )}
    </div>
  );
}

function SourceHeading({ source }: { source: MediaSourceInfo }) {
  return (
    <div className="track-source-heading">
      <FileArchive size={14} />
      <b title={source.sourcePath}>{fileNameOf(source.sourcePath)}</b>
      <span>{source.containerType}</span>
      <span>{formatDuration(source.durationNanoseconds)}</span>
      {source.title && <span title="容器标题">{source.title}</span>}
    </div>
  );
}

/** Tracks grouped by input file: chosen for a new MKV, or for separate files when extracting. */
export function TrackList({ task, readOnly, importing }: TrackListProps) {
  const isExtraction = task.engine === 'mkvextract';
  const tracks = task.trackOptions ?? [];
  return (
    <>
      {isExtraction ? <ExtractionToolbar /> : <ImportToolbar task={task} readOnly={readOnly} importing={importing} />}
      <BulkSelection task={task} isExtraction={isExtraction} />
      <div className="track-inspector-summary">
        <span><strong>{tracks.length}</strong> 条轨道</span>
        <span><strong>{selectedTrackCount(task)}</strong> 条已选择</span>
        <small>{isExtraction ? '勾选的轨道将分别无损提取；扩展名按原编码生成。' : '轨道设置只改封装元数据，不会重新编码。'}</small>
      </div>
      <div className="track-list" role="list" aria-label="媒体轨道列表">
        {task.sourceInfo?.map((source, sourceIndex) => (
          <div className="track-source" key={source.sourcePath}>
            <SourceHeading source={source} />
            {tracks.filter((track) => track.sourceIndex === sourceIndex).map((track) => (
              <TrackRow key={track.key} taskId={task.id} track={track} isExtraction={isExtraction} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
