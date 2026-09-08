import {
  AlertTriangle,
  AudioLines,
  Captions,
  Check,
  FileArchive,
  FileBox,
  Languages,
  ListTree,
  LoaderCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Replace,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  MediaTask,
  MkvAttachmentOption,
  MkvChapterAtom,
  MkvChapterDisplay,
  MkvChapterEdition,
  MkvTrackOption,
} from '../domain/types';
import type { ResourceView } from '../domain/windowSizing';
import { filenameOf } from '../domain/taskFactory';
import { countChapterAtoms } from '../domain/mkv';

interface TrackInspectorProps {
  onAddTracks: (taskId: string, paths?: string[]) => void;
  addingTracks: boolean;
  readOnly?: boolean;
  task?: MediaTask;
  multipleTasks: boolean;
  view: ResourceView;
  onViewChange: (view: ResourceView) => void;
  onChange: (taskId: string, trackKey: string, patch: Partial<MkvTrackOption>) => void;
  onAttachmentChange: (taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>) => void;
  onAddAttachments: (taskId: string) => void;
  onReplaceAttachment: (taskId: string, attachmentKey: string) => void;
  onRemoveNewAttachment: (taskId: string, attachmentKey: string) => void;
  onChaptersChange: (taskId: string, editions: MkvChapterEdition[]) => void;
  onRetry: (taskId: string) => void;
}

const typeLabels = { video: '视频', audio: '音频', subtitles: '字幕', buttons: '按钮', unknown: '其他' } as const;

function TrackIcon({ type }: { type: MkvTrackOption['type'] }) {
  if (type === 'video') return <Video size={16} />;
  if (type === 'audio') return <AudioLines size={16} />;
  if (type === 'subtitles') return <Captions size={16} />;
  return <FileBox size={16} />;
}

function durationLabel(nanoseconds?: number): string {
  if (!nanoseconds) return '时长未知';
  const seconds = Math.round(nanoseconds / 1_000_000_000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest].map((value) => String(value).padStart(2, '0')).join(':');
}

function technicalSummary(track: MkvTrackOption): string {
  if (track.type === 'video') return track.displayDimensions || track.pixelDimensions || '分辨率未知';
  if (track.type === 'audio') {
    const parts = [track.audioChannels ? `${track.audioChannels} 声道` : '', track.audioSamplingFrequency ? `${track.audioSamplingFrequency} Hz` : ''];
    return parts.filter(Boolean).join(' · ') || '音频参数未知';
  }
  return track.codecId || '字幕格式未知';
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function newDisplay(): MkvChapterDisplay {
  return { key: crypto.randomUUID(), title: '未命名章节', language: 'eng' };
}

function newChapter(start = '00:00:00.000'): MkvChapterAtom {
  return { key: crypto.randomUUID(), start, end: '', hidden: false, enabled: true, displays: [newDisplay()], children: [] };
}

function mapChapter(chapters: MkvChapterAtom[], key: string, mutate: (chapter: MkvChapterAtom) => MkvChapterAtom): MkvChapterAtom[] {
  return chapters.map((chapter) => chapter.key === key
    ? mutate(chapter)
    : { ...chapter, children: mapChapter(chapter.children, key, mutate) });
}

function removeChapter(chapters: MkvChapterAtom[], key: string): MkvChapterAtom[] {
  return chapters.filter((chapter) => chapter.key !== key).map((chapter) => ({ ...chapter, children: removeChapter(chapter.children, key) }));
}

interface ChapterRowProps {
  chapter: MkvChapterAtom;
  depth: number;
  onPatch: (key: string, patch: Partial<MkvChapterAtom>) => void;
  onDelete: (key: string) => void;
  onAddChild: (key: string) => void;
  onDisplayPatch: (chapterKey: string, displayKey: string, patch: Partial<MkvChapterDisplay>) => void;
  onAddDisplay: (chapterKey: string) => void;
  onDeleteDisplay: (chapterKey: string, displayKey: string) => void;
}

function ChapterRow({ chapter, depth, onPatch, onDelete, onAddChild, onDisplayPatch, onAddDisplay, onDeleteDisplay }: ChapterRowProps) {
  const primary = chapter.displays[0] ?? newDisplay();
  return (
    <>
      <div className="chapter-row" style={{ '--chapter-depth': depth, '--chapter-indent': `${Math.min(depth, 8) * 16}px` } as React.CSSProperties}>
        <div className="chapter-level" title={`层级 ${depth + 1}`}><span>{depth + 1}</span></div>
        <label><small>开始时间</small><input value={chapter.start} placeholder="00:00:00.000" onChange={(event) => onPatch(chapter.key, { start: event.target.value })} /></label>
        <label><small>结束时间（可空）</small><input value={chapter.end ?? ''} placeholder="由下一章决定" onChange={(event) => onPatch(chapter.key, { end: event.target.value })} /></label>
        <label className="chapter-title"><small>章节标题</small><input value={primary.title} maxLength={1000} onChange={(event) => onDisplayPatch(chapter.key, primary.key, { title: event.target.value })} /></label>
        <label className="chapter-language"><small>语言</small><input value={primary.language} maxLength={35} placeholder="eng" onChange={(event) => onDisplayPatch(chapter.key, primary.key, { language: event.target.value })} /></label>
        <div className="chapter-flags">
          <button type="button" className={chapter.enabled ? 'is-active' : ''} title="启用：播放器可以显示和跳转到该章节。" onClick={() => onPatch(chapter.key, { enabled: !chapter.enabled })}>启用</button>
          <button type="button" className={chapter.hidden ? 'is-active' : ''} title="隐藏：章节保留在文件中，但播放器通常不会列出。" onClick={() => onPatch(chapter.key, { hidden: !chapter.hidden })}>隐藏</button>
        </div>
        <div className="chapter-actions">
          <button type="button" title="增加另一种语言的章节标题" onClick={() => onAddDisplay(chapter.key)}><Languages size={13} /></button>
          <button type="button" title="增加下级章节" onClick={() => onAddChild(chapter.key)}><Plus size={13} /></button>
          <button type="button" className="danger-icon" title="从输出章节中删除" onClick={() => onDelete(chapter.key)}><Trash2 size={13} /></button>
        </div>
      </div>
      {chapter.displays.slice(1).map((display) => (
        <div className="chapter-translation" style={{ '--chapter-depth': depth, '--chapter-indent': `${Math.min(depth, 8) * 16}px` } as React.CSSProperties} key={display.key}>
          <Languages size={13} />
          <input value={display.title} maxLength={1000} aria-label="备用章节标题" placeholder="另一种语言的标题" onChange={(event) => onDisplayPatch(chapter.key, display.key, { title: event.target.value })} />
          <input value={display.language} maxLength={35} aria-label="备用章节语言" placeholder="eng" onChange={(event) => onDisplayPatch(chapter.key, display.key, { language: event.target.value })} />
          <input value={display.languageIetf ?? ''} maxLength={35} aria-label="IETF 语言标签" placeholder="zh-Hans（可空）" onChange={(event) => onDisplayPatch(chapter.key, display.key, { languageIetf: event.target.value })} />
          <button type="button" title="删除这个语言标题" onClick={() => onDeleteDisplay(chapter.key, display.key)}><Trash2 size={12} /></button>
        </div>
      ))}
      {chapter.children.map((child) => <ChapterRow key={child.key} chapter={child} depth={depth + 1} onPatch={onPatch} onDelete={onDelete} onAddChild={onAddChild} onDisplayPatch={onDisplayPatch} onAddDisplay={onAddDisplay} onDeleteDisplay={onDeleteDisplay} />)}
    </>
  );
}

export function TrackInspector(props: TrackInspectorProps) {
  const { task, multipleTasks, onChange, onRetry } = props;
  const [draggingTracks, setDraggingTracks] = useState(false);
  const trackDragDepth = useRef(0);
  useEffect(() => { trackDragDepth.current = 0; setDraggingTracks(false); }, [task?.id, props.view, props.readOnly]);
  if (multipleTasks) {
    return <div className="track-state-note"><FileArchive size={20} /><div><strong>请只选择一个 MKV 任务</strong><p>轨道、附件和章节结构因文件而异，资源编辑不会批量套用到不同文件。</p></div></div>;
  }
  if (!task) {
    return <div className="track-state-note"><FileArchive size={20} /><div><strong>导入文件后显示 MKV 结构</strong><p>内置 MKVToolNix 会读取轨道、附件内容信息和完整章节树。</p></div></div>;
  }
  if (task.inspectionStatus === 'loading' || task.inspectionStatus === 'idle') {
    return <div className="track-state-note is-loading"><LoaderCircle size={20} /><div><strong>正在读取容器资源</strong><p>分析轨道、附件与章节，不会修改源文件。</p></div></div>;
  }
  if (task.inspectionStatus === 'error') {
    return (
      <div className="track-state-note is-error">
        <AlertTriangle size={20} />
        <div><strong>容器读取失败</strong><p>{task.inspectionError || '无法识别媒体文件。'}</p></div>
        <button type="button" disabled={props.readOnly} onClick={() => onRetry(task.id)}><RefreshCw size={14} />重试</button>
      </div>
    );
  }

  const extraction = task.engine === 'mkvextract';
  const view = extraction ? 'tracks' : props.view;
  const tracks = task.trackOptions ?? [];
  const attachments = task.attachmentOptions ?? [];
  const editions = task.chapterEditions ?? [];
  const selectedCount = tracks.filter((track) => track.selected).length;

  const updateEditions = (next: MkvChapterEdition[]) => props.onChaptersChange(task.id, next);
  const patchChapter = (key: string, patch: Partial<MkvChapterAtom>) => updateEditions(editions.map((edition) => ({ ...edition, chapters: mapChapter(edition.chapters, key, (chapter) => ({ ...chapter, ...patch })) })));
  const deleteChapterByKey = (key: string) => updateEditions(editions.map((edition) => ({ ...edition, chapters: removeChapter(edition.chapters, key) })));
  const addChild = (key: string) => updateEditions(editions.map((edition) => ({ ...edition, chapters: mapChapter(edition.chapters, key, (chapter) => ({ ...chapter, children: [...chapter.children, newChapter(chapter.start)] })) })));
  const patchDisplay = (chapterKey: string, displayKey: string, patch: Partial<MkvChapterDisplay>) => updateEditions(editions.map((edition) => ({
    ...edition,
    chapters: mapChapter(edition.chapters, chapterKey, (chapter) => ({ ...chapter, displays: chapter.displays.map((display) => display.key === displayKey ? { ...display, ...patch } : display) })),
  })));
  const addDisplay = (chapterKey: string) => updateEditions(editions.map((edition) => ({ ...edition, chapters: mapChapter(edition.chapters, chapterKey, (chapter) => ({ ...chapter, displays: [...chapter.displays, newDisplay()] })) })));
  const deleteDisplay = (chapterKey: string, displayKey: string) => updateEditions(editions.map((edition) => ({ ...edition, chapters: mapChapter(edition.chapters, chapterKey, (chapter) => ({ ...chapter, displays: chapter.displays.length > 1 ? chapter.displays.filter((display) => display.key !== displayKey) : chapter.displays })) })));

  return (
    <div className={`track-inspector resource-view-${view} ${draggingTracks ? 'is-track-drop-target' : ''}`}
      onDragEnter={(event) => {
        if (extraction || view !== 'tracks' || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault(); event.stopPropagation(); trackDragDepth.current += 1; setDraggingTracks(true);
      }}
      onDragLeave={(event) => {
        if (extraction || view !== 'tracks') return;
        event.stopPropagation(); trackDragDepth.current = Math.max(0, trackDragDepth.current - 1);
        if (!trackDragDepth.current) setDraggingTracks(false);
      }}
      onDragOver={(event) => {
        if (extraction || view !== 'tracks' || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = props.readOnly || props.addingTracks ? 'none' : 'copy';
      }}
      onDrop={(event) => {
        if (extraction || view !== 'tracks' || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault(); event.stopPropagation(); trackDragDepth.current = 0; setDraggingTracks(false);
        const paths = [...event.dataTransfer.files].map((file) => { try { return window.desktopApi?.getPathForFile(file) ?? ''; } catch { return ''; } }).filter(Boolean);
        props.onAddTracks(task.id, paths);
      }}>
      {draggingTracks && <div className={`track-drop-overlay ${props.readOnly ? 'is-blocked' : ''}`} role="status"><Upload size={28} /><strong>{props.readOnly ? task.status === 'completed' ? '先重置任务，即可继续添加轨道' : '当前任务暂时不能编辑' : props.addingTracks ? '正在读取轨道，请稍候' : '松开鼠标，将轨道添加到当前任务'}</strong><span>支持拖入视频、音频、SRT / ASS 等字幕文件</span></div>}
      {!extraction && (
        <div className="resource-tabs" role="tablist" aria-label="MKV 资源类型">
          <button type="button" role="tab" aria-selected={view === 'tracks'} className={view === 'tracks' ? 'is-active' : ''} onClick={() => props.onViewChange('tracks')}><Video size={14} />轨道 <b>{tracks.length}</b></button>
          <button type="button" role="tab" aria-selected={view === 'attachments'} className={view === 'attachments' ? 'is-active' : ''} onClick={() => props.onViewChange('attachments')}><Paperclip size={14} />附件 <b>{attachments.length}</b></button>
          <button type="button" role="tab" aria-selected={view === 'chapters'} className={view === 'chapters' ? 'is-active' : ''} onClick={() => props.onViewChange('chapters')}><ListTree size={14} />章节 <b>{countChapterAtoms(editions)}</b></button>
          <span>{view === 'tracks' ? '选择写入的媒体轨并编辑播放器显示信息。' : view === 'attachments' ? '保留、删除、替换或新增字体、封面等附件。' : '编辑章节层级、时间、标题、语言和显示标记。'}</span>
        </div>
      )}

      <fieldset className="resource-fields" disabled={props.readOnly}>
      {view === 'tracks' && (
        <>
          <div className={`resource-toolbar track-import-toolbar ${extraction ? 'is-extraction' : ''}`}>
            {!extraction && <Upload className="track-upload-icon" size={24} />}
            <div><strong>{extraction ? '选择要单独导出的轨道' : '拖入视频、音频或字幕，添加轨道'}</strong><span>{extraction ? '每条选中的轨道生成独立文件，下方可查看文件名。' : props.readOnly ? '当前任务为只读；已完成任务可点击“重置并编辑”后继续添加。' : '可拖到整个轨道列表区域，加入当前任务；也可以点击右侧按钮选择文件。'}</span></div>
            {!extraction && <button type="button" disabled={props.addingTracks} onClick={() => props.onAddTracks(task.id)}>{props.addingTracks ? <LoaderCircle size={14} /> : <Plus size={14} />}{props.addingTracks ? '正在读取轨道…' : '添加轨道'}</button>}
          </div>
          <div className="track-bulk-actions">
            <button type="button" className="text-button" disabled={selectedCount === tracks.length} onClick={() => tracks.forEach((track) => onChange(task.id, track.key, { selected: true }))}>{extraction ? '全选轨道' : '保留全部'}</button>
            <button type="button" className="text-button" disabled={!selectedCount} onClick={() => tracks.forEach((track) => onChange(task.id, track.key, { selected: false }))}>{extraction ? '清空选择' : '移除全部'}</button>
            {extraction && <><button type="button" className="text-button" onClick={() => tracks.forEach((track) => onChange(task.id, track.key, { selected: track.type === 'audio' }))}>仅选音频</button><button type="button" className="text-button" onClick={() => tracks.forEach((track) => onChange(task.id, track.key, { selected: track.type === 'subtitles' }))}>仅选字幕</button></>}
          </div>
          <div className="track-inspector-summary"><span><strong>{tracks.length}</strong> 条轨道</span><span><strong>{selectedCount}</strong> 条已选择</span><small>{extraction ? '勾选的轨道将分别无损提取；扩展名按原编码生成。' : '轨道设置只改封装元数据，不会重新编码。'}</small></div>
          <div className="track-list" role="list" aria-label="媒体轨道列表">
            {(task.sourceInfo ?? []).map((source, sourceIndex) => (
              <div className="track-source" key={`${sourceIndex}:${source.sourcePath}`}>
                <div className="track-source-heading"><FileArchive size={14} /><b title={source.sourcePath}>{filenameOf(source.sourcePath)}</b><span>{source.containerType}</span><span>{durationLabel(source.durationNanoseconds)}</span>{source.title && <span title="容器标题">{source.title}</span>}</div>
                {tracks.filter((track) => track.sourceIndex === sourceIndex).map((track) => (
                  <div className={`track-row ${extraction ? 'is-extract' : 'is-mux'} ${track.selected ? 'is-selected' : 'is-excluded'}`} key={track.key} role="listitem">
                    <label className="track-check" title={extraction ? '决定是否提取这条轨道' : '决定是否写入新 MKV'}><input type="checkbox" aria-label={`${extraction ? '提取' : '保留'} ${typeLabels[track.type]}轨道 ${track.key}`} checked={track.selected} onChange={(event) => onChange(task.id, track.key, { selected: event.target.checked })} /><span>{track.selected && <Check size={17} />}</span></label>
                    <div className="track-identity"><b><TrackIcon type={track.type} />#{track.id} {typeLabels[track.type]}{!track.selected && !extraction && <em>已移除</em>}</b><span title={track.codecId}>{track.codec || track.codecId || '未知编码'}</span><small>{technicalSummary(track)}</small></div>
                    {extraction ? <div className="track-output" title={track.outputPath}><small>输出文件</small><b>{track.outputPath ? filenameOf(track.outputPath) : '尚未生成路径'}</b></div> : <>
                      <label className="track-language" title="写入语言元数据，帮助播放器自动选择。"><small>语言</small><input value={track.languageIetf || track.language} maxLength={35} placeholder="und" onChange={(event) => onChange(task.id, track.key, { language: event.target.value, languageIetf: event.target.value })} /></label>
                      <label className="track-name" title="播放器轨道菜单中显示的名称。"><small>轨道名称</small><input value={track.name} maxLength={500} placeholder="未命名" onChange={(event) => onChange(task.id, track.key, { name: event.target.value })} /></label>
                      <div className="track-flags"><button type="button" className={track.defaultTrack ? 'is-active' : ''} title="播放器通常优先启用该类型的默认轨道。" onClick={() => onChange(task.id, track.key, { defaultTrack: !track.defaultTrack })}>默认</button><button type="button" className={track.forcedTrack ? 'is-active' : ''} title="常用于应自动出现的字幕。" onClick={() => onChange(task.id, track.key, { forcedTrack: !track.forcedTrack })}>强制</button></div>
                      <button type="button" className={`track-remove-button ${track.selected ? 'danger-icon' : ''}`} aria-label={`${track.selected ? '移除' : '恢复'}轨道 ${track.key}`} onClick={() => onChange(task.id, track.key, { selected: !track.selected })}>{track.selected ? <Trash2 size={13} /> : <RefreshCw size={13} />}{track.selected ? '移除' : '恢复'}</button>
                    </>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {view === 'attachments' && (
        <div className="attachment-editor">
          <div className="resource-toolbar"><div><strong>{attachments.filter((item) => item.selected).length} / {attachments.length} 个附件将写入</strong><span>取消勾选会从新 MKV 中移除；源文件始终不变。</span></div><button type="button" onClick={() => props.onAddAttachments(task.id)}><Plus size={14} />添加附件</button></div>
          {attachments.length === 0 ? <div className="resource-empty"><Paperclip size={22} /><strong>当前没有附件</strong><span>可添加字体、封面、说明文件或任意二进制资源。</span><button type="button" onClick={() => props.onAddAttachments(task.id)}><Plus size={14} />选择文件</button></div> : <div className="attachment-list">
            {attachments.map((attachment) => <div className={`attachment-row ${attachment.selected ? 'is-selected' : ''}`} key={attachment.key}>
              <label className="resource-check" title="决定该附件是否写入输出 MKV"><input type="checkbox" checked={attachment.selected} onChange={(event) => props.onAttachmentChange(task.id, attachment.key, { selected: event.target.checked })} /><span><Paperclip size={14} /></span></label>
              <div className="attachment-identity"><b>{attachment.isNew ? '新增' : `#${attachment.id}`} · {sizeLabel(attachment.size)}</b><small title={attachment.replacementPath || attachment.externalPath}>{attachment.replacementPath ? `替换内容：${filenameOf(attachment.replacementPath)}` : attachment.isNew ? filenameOf(attachment.externalPath ?? attachment.fileName) : `来自输入 ${attachment.sourceIndex + 1}`}</small></div>
              <label><small>文件名</small><input value={attachment.fileName} maxLength={500} onChange={(event) => props.onAttachmentChange(task.id, attachment.key, { fileName: event.target.value })} /></label>
              <label><small>MIME 类型</small><input value={attachment.contentType} maxLength={200} placeholder="application/octet-stream" onChange={(event) => props.onAttachmentChange(task.id, attachment.key, { contentType: event.target.value })} /></label>
              <label><small>说明</small><input value={attachment.description ?? ''} maxLength={1000} placeholder="可选" onChange={(event) => props.onAttachmentChange(task.id, attachment.key, { description: event.target.value })} /></label>
              <div className="attachment-actions">{!attachment.isNew && <button type="button" title={attachment.replacementPath ? '取消内容替换' : '用另一个文件替换附件内容'} onClick={() => attachment.replacementPath ? props.onAttachmentChange(task.id, attachment.key, { replacementPath: undefined }) : props.onReplaceAttachment(task.id, attachment.key)}><Replace size={13} /></button>}<button type="button" className="danger-icon" title={attachment.isNew ? '移除新增计划' : '不写入输出 MKV'} onClick={() => attachment.isNew ? props.onRemoveNewAttachment(task.id, attachment.key) : props.onAttachmentChange(task.id, attachment.key, { selected: false })}><Trash2 size={13} /></button></div>
            </div>)}
          </div>}
        </div>
      )}

      {view === 'chapters' && (
        <div className="chapter-editor">
          <div className="resource-toolbar"><div><strong>{editions.length} 个版本 · {countChapterAtoms(editions)} 个章节</strong><span>时间支持 HH:MM:SS.mmm；留空结束时间时由后续章节或媒体结尾决定。</span></div><button type="button" onClick={() => updateEditions([...editions, { key: crypto.randomUUID(), sourceIndex: 0, defaultEdition: editions.length === 0, hidden: false, ordered: false, chapters: [newChapter()] }])}><Plus size={14} />添加章节版本</button></div>
          {editions.length === 0 ? <div className="resource-empty"><ListTree size={22} /><strong>输出 MKV 将不包含章节</strong><span>添加章节版本后可建立普通章节与嵌套子章节。</span><button type="button" onClick={() => updateEditions([{ key: crypto.randomUUID(), sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [newChapter()] }])}><Plus size={14} />创建第一章</button></div> : editions.map((edition, editionIndex) => (
            <section className="chapter-edition" key={edition.key}>
              <header><div><ListTree size={14} /><strong>章节版本 {editionIndex + 1}</strong><span>{countChapterAtoms([edition])} 个条目</span></div><div className="edition-flags"><button type="button" className={edition.defaultEdition ? 'is-active' : ''} title="播放器默认显示这个章节版本。" onClick={() => updateEditions(editions.map((item) => item.key === edition.key ? { ...item, defaultEdition: !item.defaultEdition } : item))}>默认</button><button type="button" className={edition.ordered ? 'is-active' : ''} title="有序章节允许按章节定义重排播放段；普通视频通常关闭。" onClick={() => updateEditions(editions.map((item) => item.key === edition.key ? { ...item, ordered: !item.ordered } : item))}>有序</button><button type="button" className={edition.hidden ? 'is-active' : ''} title="播放器通常不会显示隐藏的章节版本。" onClick={() => updateEditions(editions.map((item) => item.key === edition.key ? { ...item, hidden: !item.hidden } : item))}>隐藏</button><button type="button" title="添加顶层章节" onClick={() => updateEditions(editions.map((item) => item.key === edition.key ? { ...item, chapters: [...item.chapters, newChapter()] } : item))}><Plus size={13} /></button><button type="button" className="danger-icon" title="删除整个章节版本" onClick={() => updateEditions(editions.filter((item) => item.key !== edition.key))}><Trash2 size={13} /></button></div></header>
              <div className="chapter-list">{edition.chapters.map((chapter) => <ChapterRow key={chapter.key} chapter={chapter} depth={0} onPatch={patchChapter} onDelete={deleteChapterByKey} onAddChild={addChild} onDisplayPatch={patchDisplay} onAddDisplay={addDisplay} onDeleteDisplay={deleteDisplay} />)}{edition.chapters.length === 0 && <button type="button" className="add-first-chapter" onClick={() => updateEditions(editions.map((item) => item.key === edition.key ? { ...item, chapters: [newChapter()] } : item))}><Plus size={13} />添加章节</button>}</div>
            </section>
          ))}
        </div>
      )}
      </fieldset>
    </div>
  );
}
