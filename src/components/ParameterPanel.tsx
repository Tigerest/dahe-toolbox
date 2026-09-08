import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, ChevronUp, Clipboard, FolderOutput, Info, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FeatureDefinition, FeatureId, MediaTask, MkvAttachmentOption, MkvChapterEdition, MkvTrackOption, TaskEngine, TaskParameters } from '../domain/types';
import { FEATURE_GUIDES, type ParameterTab } from '../domain/featureGuides';
import { filenameOf } from '../domain/taskFactory';
import type { ResourceView } from '../domain/windowSizing';
import { TrackInspector } from './TrackInspector';
import { PanelResizeHandle } from './PanelResizeHandle';
import { PresetChoices, TimeEditor } from './FeatureControls';

const heightStorageKey = 'dahe.editor-heights.v1';
function readEditorHeights(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(heightStorageKey) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved)
      ? Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value >= 300)) : {};
  } catch { return {}; }
}

const editorTitles: Record<FeatureId, string> = {
  'video-transcode': '编码与画质', 'lossless-trim': '片段剪辑', 'video-merge': '片段编排',
  'audio-tools': '音频处理', 'subtitle-watermark': '字幕保留', 'mkv-workshop': 'MKV 资源编辑',
  'track-extract': '轨道导出', 'gif-image': '画面导出',
};

const tabs: Array<{ id: ParameterTab; label: string }> = [
  { id: 'preset', label: '概览 / 预设' },
  { id: 'input', label: '输入 / 剪辑' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
  { id: 'subtitle', label: '字幕' },
  { id: 'filter', label: '滤镜' },
  { id: 'output', label: '输出 / 封装' },
  { id: 'advanced', label: '高级' },
];

interface FieldProps {
  label: string;
  description: string;
  children: ReactNode;
  wide?: boolean;
}

function Field({ label, description, children, wide }: FieldProps) {
  const id = useId();
  return (
    <div className={`parameter-field ${wide ? 'is-wide' : ''}`}>
      <div className="field-heading">
        <label htmlFor={id}>{label}</label>
        <span className="help-dot" title={description}><Info size={13} /></span>
      </div>
      {isValidElement<{ id?: string; 'aria-describedby'?: string }>(children) && ['input', 'select'].includes(String(children.type)) ? cloneElement(children, { id, 'aria-describedby': `${id}-help` }) : children}
      <small id={`${id}-help`}>{description}</small>
    </div>
  );
}

interface ParameterPanelProps {
  parameters: TaskParameters;
  modeLabel: string;
  presetName: string;
  presetDescription: string;
  compatibility: string;
  commandPreview?: string;
  capabilities?: FfmpegCapabilities;
  engine?: TaskEngine;
  task?: MediaTask;
  multipleTasks: boolean;
  feature?: FeatureDefinition;
  restriction?: string;
  completedCount: number;
  resettingTasks: boolean;
  onResetCompleted: () => void;
  issue?: string;
  panelRequest: { tab: ParameterTab; sequence: number; reveal?: boolean };
  outputDirectory: string;
  onEditDraft: () => void;
  onTaskPresetChange: (id: string) => void;
  onDraftPresetChange: (id: string) => void;
  onSelectFeature: (id: FeatureId) => void;
  onAddSources: (taskId: string, paths?: string[]) => void;
  onRemoveSource: (taskId: string, index: number) => void;
  importingSources: boolean;
  onMoveSource: (taskId: string, index: number, direction: -1 | 1) => void;
  onOutputDirectory: () => void;
  onChange: (patch: Partial<TaskParameters>) => void;
  onTrackChange: (taskId: string, trackKey: string, patch: Partial<MkvTrackOption>) => void;
  onAttachmentChange: (taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>) => void;
  onAddAttachments: (taskId: string) => void;
  onReplaceAttachment: (taskId: string, attachmentKey: string) => void;
  onRemoveNewAttachment: (taskId: string, attachmentKey: string) => void;
  onChaptersChange: (taskId: string, editions: MkvChapterEdition[]) => void;
  onLayoutChange: (layout: { resourceView: ResourceView; panelExpanded: boolean; mkvEditor: boolean }) => void;
  onRetryInspection: (taskId: string) => void;
  onReset: () => void;
}

export function ParameterPanel({
  parameters,
  modeLabel,
  presetName,
  presetDescription,
  compatibility,
  commandPreview,
  capabilities,
  engine,
  task,
  multipleTasks,
  feature, restriction, completedCount, resettingTasks, onResetCompleted, issue, panelRequest, outputDirectory, onEditDraft, onTaskPresetChange, onMoveSource, onOutputDirectory,
  onDraftPresetChange, onSelectFeature, onAddSources, onRemoveSource, importingSources,
  onChange,
  onTrackChange,
  onAttachmentChange,
  onAddAttachments,
  onReplaceAttachment,
  onRemoveNewAttachment,
  onChaptersChange,
  onLayoutChange,
  onRetryInspection,
  onReset,
}: ParameterPanelProps) {
  const [activeTab, setActiveTab] = useState<ParameterTab>('preset');
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resourceView, setResourceView] = useState<ResourceView>('tracks');
  const [copyError, setCopyError] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const guide = feature ? FEATURE_GUIDES[feature.id] : undefined;
  const [heights, setHeights] = useState(readEditorHeights);
  const [viewportHeight, setViewportHeight] = useState(window.innerHeight);
  const featureId = feature?.id ?? 'video-transcode';
  const composition = ['mkv-workshop', 'track-extract', 'video-merge'].includes(featureId);
  const maximumHeight = Math.max(600, viewportHeight - 150);
  const defaultHeight = Math.max(composition ? 380 : 440, viewportHeight - (composition ? 580 : 375));
  const editorHeight = Math.min(maximumHeight, Math.max(300, heights[featureId] ?? defaultHeight));
  const resetHeight = () => setHeights((current) => { const next = { ...current }; delete next[featureId]; return next; });
  useEffect(() => {
    const resize = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { try { localStorage.setItem(heightStorageKey, JSON.stringify(heights)); } catch { /* Layout remains usable without storage. */ } }, 200);
    return () => window.clearTimeout(timer);
  }, [heights]);

  useEffect(() => {
    setActiveTab(panelRequest.tab); setCollapsed(false);
    if (panelRequest.reveal) {
      const frame = requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest' }));
      return () => cancelAnimationFrame(frame);
    }
  }, [panelRequest]);
  useEffect(() => {
    setResourceView('tracks');
    if (feature) { setActiveTab(FEATURE_GUIDES[feature.id].target); setCollapsed(false); }
  }, [task?.id, feature?.id]);

  useEffect(() => setCopied(false), [commandPreview]);
  const activeEngine = task?.engine ?? engine;
  const mkvToolMode = activeEngine === 'mkvmerge' || activeEngine === 'mkvextract';
  const visibleTabs = tabs.filter((tab) => {
    if (mkvToolMode) return ['preset', 'input', 'output', 'advanced'].includes(tab.id);
    if (feature?.id === 'audio-tools') return !['video', 'subtitle', 'filter'].includes(tab.id);
    if (['gif-image', 'subtitle-watermark', 'video-merge'].includes(featureId)) return ['preset', 'input', 'output', 'advanced', ...(featureId === 'subtitle-watermark' ? ['subtitle'] : [])].includes(tab.id);
    if (featureId === 'lossless-trim') return !['filter'].includes(tab.id);
    return true;
  });
  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.id === activeTab)) setActiveTab(guide?.target ?? 'preset');
  }, [activeTab, feature?.id, mkvToolMode]);
  const effectiveResourceView = activeEngine === 'mkvextract' ? 'tracks' : resourceView;
  const resourceEditor = activeTab === 'input' && activeEngine === 'mkvmerge' && effectiveResourceView !== 'tracks';
  useEffect(() => {
    onLayoutChange({ resourceView: mkvToolMode && activeTab === 'input' ? effectiveResourceView : 'tracks', panelExpanded: !collapsed, mkvEditor: mkvToolMode && activeTab === 'input' });
  }, [activeTab, collapsed, effectiveResourceView, mkvToolMode, onLayoutChange]);

  const copyCommand = async () => {
    if (!commandPreview) return;
    try {
      await navigator.clipboard.writeText(commandPreview);
      setCopied(true); setCopyError(false);
      window.setTimeout(() => setCopied(false), 1200);
    } catch { setCopyError(true); }
  };

  return (
    <>
    {!collapsed && <PanelResizeHandle height={editorHeight} minimum={300} maximum={maximumHeight} onChange={(height) => {
      setHeights((current) => ({ ...current, [featureId]: height }));
      if (composition) requestAnimationFrame(() => panelRef.current?.closest('.workspace-main')?.scrollBy({ top: height - editorHeight }));
    }} onReset={resetHeight} />}
    <section ref={panelRef} data-feature={featureId} style={{ height: collapsed ? 90 : editorHeight, flexBasis: collapsed ? 90 : editorHeight }} className={`parameter-panel ${collapsed ? 'is-collapsed' : ''} ${resourceEditor ? 'is-resource-editor' : ''}`}>
      <div className={`parameter-scope ${task ? 'is-task' : ''}`}>
        <div><span>{modeLabel}</span><strong title={task?.sources.join('\n')}>{task ? `${task.featureName} · ${filenameOf(task.sources[0])}${multipleTasks ? ' 等' : ''}` : feature?.name}</strong></div>
        {task && <button className="text-button" onClick={onEditDraft}>返回新任务参数<ArrowRight size={14} /></button>}
      </div>
      <div className="parameter-tabs">
        <div className="parameter-mode">
          <strong>{editorTitles[featureId]}</strong>
          <small>{restriction ? '查看执行参数' : task ? '修改即时保存到所选任务' : '只影响之后添加的文件'}</small>
        </div>
        <div className="tabs-scroll">
          {visibleTabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              className={activeTab === tab.id ? 'is-active' : ''}
              aria-pressed={activeTab === tab.id}
              onClick={() => { setActiveTab(tab.id); setCollapsed(false); }}
            >
              {tab.id === 'input' && mkvToolMode ? '输入 / 资源' : tab.id === 'input' && featureId === 'video-merge' ? '输入 / 顺序' : tab.id === 'input' && featureId === 'lossless-trim' ? '剪辑范围' : tab.id === 'input' && featureId === 'gif-image' ? '画面与尺寸' : tab.label}
            </button>
          ))}
        </div>
        <button type="button" className="panel-icon-button" onClick={onReset} disabled={!!restriction} title="恢复当前预设" aria-label="恢复当前预设参数">
          <RotateCcw size={15} />
        </button>
        <button type="button" className="panel-icon-button" onClick={() => setCollapsed((value) => !value)} title={collapsed ? '展开参数区' : '收起参数区'} aria-expanded={!collapsed} aria-label={collapsed ? '展开参数区' : '收起参数区'}>
          {collapsed ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
      </div>

      {!collapsed && (
        <div className="parameter-content" key={activeTab}>
          {restriction && <div className="parameter-notice completed-edit-notice"><Info size={15} /><span>{restriction}</span>{completedCount > 0 && <button className="soft-button" disabled={resettingTasks} onClick={onResetCompleted}><RotateCcw size={14} />{resettingTasks ? '正在检查输出文件…' : `重置并编辑${completedCount > 1 ? ` (${completedCount})` : ''}`}</button>}</div>}
          {!restriction && multipleTasks && <div className="parameter-notice"><Info size={15} />显示第一个所选任务的参数；只把你修改的字段应用到全部所选任务。</div>}
          {issue && <div className="parameter-notice is-warning" role="status"><Info size={15} /><span>{issue}</span></div>}
          {copyError && <div className="parameter-notice">复制失败，请选中下方命令手动复制。</div>}
          <fieldset className="parameter-fields" disabled={!!restriction && !(mkvToolMode && activeTab === 'input')}>
          {feature && activeTab === guide?.target && feature.presets.length > 1 && !mkvToolMode && <PresetChoices feature={feature} presetName={presetName} onSelect={task ? onTaskPresetChange : onDraftPresetChange} />}
          {activeTab === 'preset' && (
            <div className="preset-overview">
              <div className="preset-card primary-preset-card">
                <small>当前预设</small>
                <h3>{presetName}</h3>
                {task && feature && <label className="task-preset-picker">为所选任务更换预设<select aria-label="所选任务预设" value={task.presetId} onChange={(event) => onTaskPresetChange(event.target.value)}>{feature.presets.map((preset) => <option value={preset.id} key={preset.id}>{preset.name}</option>)}</select></label>}
                <p>{presetDescription}</p>
                <span>适用范围：{compatibility}</span>
              </div>
              <div className="impact-card">
                <span><small>{parameters.videoCodec === 'disable' ? '音频编码' : '画质倾向'}</small><b>{parameters.videoCodec === 'disable' ? parameters.audioCodec.toUpperCase() : parameters.videoCodec === 'copy' ? '保持原始' : parameters.quality <= 20 ? '很高' : parameters.quality <= 25 ? '均衡' : '节省体积'}</b></span>
                <span><small>处理方式</small><b>{mkvToolMode || parameters.videoCodec === 'copy' ? '无损流复制' : '重新编码'}</b></span>
                <span><small>输出格式</small><b>{parameters.outputFormat.toUpperCase()}</b></span>
                <span><small>覆盖已有输出</small><b>{parameters.overwrite ? '允许' : '禁止'}</b></span>
              </div>
              <div className="preset-tip">
                <Info size={18} />
                <div>
                  <strong>{guide?.steps}</strong>
                  <p>{guide?.tip}</p>
                  <button className="text-button" onClick={() => setActiveTab(guide?.target ?? 'input')}>{guide?.action}<ArrowRight size={14} /></button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'input' && (
            <>
            {!mkvToolMode && task && <div className="input-source-list"><div className="input-source-heading"><strong>{feature?.id === 'video-merge' ? '合并顺序' : '输入文件'} · {task.sources.length} 个</strong><span>{feature?.id === 'video-merge' ? '按下列顺序从上到下连接，使用箭头调整。' : '输入文件保持不变，处理结果写入输出目录。'}</span></div>{task.sources.map((source, index) => <div key={`${index}:${source}`} className="input-source-row"><span>{String(index + 1).padStart(2, '0')}</span><b title={source}>{filenameOf(source)}</b><small title={source}>{source}</small>{feature?.id === 'video-merge' && !multipleTasks && <><button disabled={index === 0} onClick={() => onMoveSource(task.id, index, -1)} aria-label={`上移 ${filenameOf(source)}`} title="向前移动"><ArrowUp size={14} /></button><button disabled={index === task.sources.length - 1} onClick={() => onMoveSource(task.id, index, 1)} aria-label={`下移 ${filenameOf(source)}`} title="向后移动"><ArrowDown size={14} /></button><button disabled={task.sources.length < 2} onClick={() => onRemoveSource(task.id, index)} aria-label={`移除片段 ${filenameOf(source)}`} title="从合并清单移除"><Trash2 size={14} /></button></>}</div>)}</div>}
            {featureId === 'video-merge' && <div className="merge-workflow-note"><div><strong>{task ? `${task.sources.length} 个片段 → 1 个输出视频` : '先添加需要连接的片段'}</strong><p>按上方清单顺序依次播放。所有片段需具有相同的编码、尺寸、帧率和音频参数。</p></div><button type="button" className="soft-button" disabled={!task || multipleTasks || importingSources} onClick={() => task && onAddSources(task.id)}><Plus size={15} />{importingSources ? '正在添加…' : '添加片段到此任务'}</button></div>}
            {mkvToolMode ? (
              <TrackInspector
                task={task}
                multipleTasks={multipleTasks}
                readOnly={!!restriction}
                view={effectiveResourceView}
                onViewChange={setResourceView}
                onChange={onTrackChange}
                onAddTracks={onAddSources}
                addingTracks={importingSources}
                onAttachmentChange={onAttachmentChange}
                onAddAttachments={onAddAttachments}
                onReplaceAttachment={onReplaceAttachment}
                onRemoveNewAttachment={onRemoveNewAttachment}
                onChaptersChange={onChaptersChange}
                onRetry={onRetryInspection}
              />
            ) : ['lossless-trim', 'gif-image'].includes(featureId) ? <TimeEditor parameters={parameters} imageMode={featureId === 'gif-image'} onChange={onChange} /> : featureId === 'video-merge' ? null : <div className="parameter-grid">
              <Field label="硬件解码" description="自动尝试使用显卡解码输入视频；不支持时由核心回退到软件解码。">
                <select value={parameters.hardwareDecode} onChange={(event) => onChange({ hardwareDecode: event.target.value as TaskParameters['hardwareDecode'] })}>
                  <option value="auto">自动检测</option>
                  <option value="off">关闭</option>
                </select>
              </Field>
              <Field label="剪辑起点" description="从该时间开始读取，例如 00:01:30.500；留空表示从头开始。">
                <input value={parameters.trimStart} placeholder="00:00:00.000" onChange={(event) => onChange({ trimStart: event.target.value })} />
              </Field>
              <Field label="剪辑终点" description="在该时间停止输出；使用流复制时切点精度取决于关键帧。">
                <input value={parameters.trimEnd} placeholder="保持到结尾" onChange={(event) => onChange({ trimEnd: event.target.value })} />
              </Field>
              <Field label="保留文件时间" description="任务成功后将源文件的修改时间复制到输出文件。">
                <label className="switch-row"><input type="checkbox" checked={parameters.preserveTimestamp} onChange={(event) => onChange({ preserveTimestamp: event.target.checked })} /><span />{parameters.preserveTimestamp ? '开启' : '关闭'}</label>
              </Field>
            </div>}
            </>
          )}

          {activeTab === 'video' && (
            <div className="parameter-grid">
              <Field label="视频编码器" description="复制流速度最快；软件编码兼容性稳定；硬件编码速度更快。">
                <select value={parameters.videoCodec} onChange={(event) => onChange({ videoCodec: event.target.value, ...(['copy', 'disable'].includes(event.target.value) ? { deinterlace: false } : {}) })}>
                  <option value="copy">不重新编码</option>
                  <option value="disable">不输出视频</option>
                  <option value="libx264">H.264 / x264</option>
                  <option value="libx265">H.265 / x265</option>
                  <option value="libsvtav1">AV1 / SVT-AV1</option>
                  <option value="h264_nvenc" disabled={capabilities?.hardware.h264_nvenc?.available === false}>H.264 / NVIDIA{capabilities?.hardware.h264_nvenc?.available === false ? '（不可用）' : ''}</option>
                  <option value="hevc_nvenc" disabled={capabilities?.hardware.hevc_nvenc?.available === false}>H.265 / NVIDIA{capabilities?.hardware.hevc_nvenc?.available === false ? '（不可用）' : ''}</option>
                  <option value="h264_qsv" disabled={capabilities?.hardware.h264_qsv?.available === false}>H.264 / Intel QSV{capabilities?.hardware.h264_qsv?.available === false ? '（不可用）' : ''}</option>
                  <option value="hevc_qsv" disabled={capabilities?.hardware.hevc_qsv?.available === false}>H.265 / Intel QSV{capabilities?.hardware.hevc_qsv?.available === false ? '（不可用）' : ''}</option>
                  <option value="h264_amf" disabled={capabilities?.hardware.h264_amf?.available === false}>H.264 / AMD AMF{capabilities?.hardware.h264_amf?.available === false ? '（不可用）' : ''}</option>
                  <option value="hevc_amf" disabled={capabilities?.hardware.hevc_amf?.available === false}>H.265 / AMD AMF{capabilities?.hardware.hevc_amf?.available === false ? '（不可用）' : ''}</option>
                </select>
              </Field>
              <Field label="码率控制" description="CRF适合按画质压缩；CBR用于固定码率；硬件编码器可能使用CQP或VBR。">
                <select value={parameters.rateControl} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ rateControl: event.target.value as TaskParameters['rateControl'] })}>
                  <option value="CRF">恒定质量 CRF</option>
                  <option value="CQP">恒定量化 CQP</option>
                  <option value="VBR">可变码率 VBR</option>
                  <option value="CBR">固定码率 CBR</option>
                  <option value="auto">自动</option>
                </select>
              </Field>
              <Field label={`质量值 ${parameters.quality}`} description="数值越低通常画质越高、文件越大。H.264常用18–28，推荐23。">
                <input type="range" min="0" max="51" value={parameters.quality} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ quality: Number(event.target.value) })} />
              </Field>
              <Field label="视频码率" description="使用CBR或VBR时设置，例如 5M；留空交给编码器和质量模式决定。">
                <input value={parameters.videoBitrate} placeholder="自动" disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ videoBitrate: event.target.value })} />
              </Field>
              <Field label="编码速度" description="更慢的预设通常能以相同画质生成更小文件，但编码耗时更长。">
                <select value={parameters.encoderPreset} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ encoderPreset: event.target.value })}>
                  {['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow'].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="分辨率" description="保持源分辨率最稳妥；缩小画面通常能显著降低文件体积。">
                <select value={parameters.resolution} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ resolution: event.target.value })}>
                  <option value="source">保持原始</option>
                  <option value="3840:2160">3840 × 2160</option>
                  <option value="2560:1440">2560 × 1440</option>
                  <option value="1920:1080">1920 × 1080</option>
                  <option value="1280:720">1280 × 720</option>
                  <option value="854:480">854 × 480</option>
                  <option value="720:-2">宽度 720（等比缩放）</option>
                </select>
              </Field>
              <Field label="输出帧率" description="保持原始可避免重复或丢弃帧；降低帧率可以减少动态图像的数据量。">
                <select value={parameters.framerate} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ framerate: event.target.value })}>
                  <option value="source">保持原始</option>
                  {['60', '50', '30', '25', '24', '23.976', '15'].map((value) => <option key={value} value={value}>{value} fps</option>)}
                </select>
              </Field>
              <Field label="像素格式" description="yuv420p兼容性最好；10bit格式有利于渐变和高质量HEVC，但设备要求更高。">
                <select value={parameters.pixelFormat} disabled={['copy', 'disable'].includes(parameters.videoCodec)} onChange={(event) => onChange({ pixelFormat: event.target.value })}>
                  <option value="source">自动</option>
                  <option value="yuv420p">yuv420p / 8bit</option>
                  <option value="yuv420p10le">yuv420p10le / 10bit</option>
                  <option value="yuv444p">yuv444p / 4:4:4</option>
                </select>
              </Field>
            </div>
          )}

          {activeTab === 'audio' && (
            <>
            {featureId === 'audio-tools' && <div className="parameter-notice"><Info size={15} /><div><strong>{parameters.outputFormat === 'mka' ? '导出全部音轨到一个 MKA 文件' : '导出输入文件的第一条音轨'}</strong><div>FLAC、MP3、WAV 每个文件保存一条音轨。需要指定其他 MKV 音轨时，先使用轨道提取，再转换格式。</div><button type="button" className="text-button" onClick={() => onSelectFeature('track-extract')}>前往轨道提取<ArrowRight size={13} /></button></div></div>}
            <div className="parameter-grid">
              <Field label="音频编码器" description="复制流不会损失音质；AAC兼容性好；FLAC适合无损保存。">
                <select value={parameters.audioCodec} onChange={(event) => onChange({ audioCodec: event.target.value, ...(['copy', 'disable'].includes(event.target.value) ? { audioNormalize: false } : {}), ...(featureId === 'audio-tools' ? { outputFormat: ({ flac: 'flac', libmp3lame: 'mp3', pcm_s16le: 'wav' } as Record<string, string>)[event.target.value] ?? 'mka', videoCodec: 'disable', subtitleMode: 'disable' } : {}) })}>
                  <option value="copy">不重新编码</option>
                  {featureId !== 'audio-tools' && <option value="disable">不输出音频</option>}
                  <option value="aac">AAC</option>
                  <option value="libopus">Opus</option>
                  <option value="libmp3lame">MP3</option>
                  <option value="flac">FLAC</option>
                  <option value="pcm_s16le">PCM 16bit</option>
                </select>
              </Field>
              <Field label="音频码率" description="AAC常用128k–256k；多声道音频通常需要更高码率。">
                <input value={parameters.audioBitrate} placeholder="自动" disabled={['copy', 'disable', 'flac', 'pcm_s16le'].includes(parameters.audioCodec)} onChange={(event) => onChange({ audioBitrate: event.target.value })} />
              </Field>
              <Field label="采样率" description="保持原始可避免额外重采样；音乐常见44100 Hz，视频常见48000 Hz。">
                <select value={parameters.sampleRate} disabled={['copy', 'disable'].includes(parameters.audioCodec)} onChange={(event) => onChange({ sampleRate: event.target.value })}>
                  <option value="source">保持原始</option>
                  <option value="48000">48000 Hz</option>
                  <option value="44100">44100 Hz</option>
                  <option value="32000">32000 Hz</option>
                </select>
              </Field>
              <Field label="声道布局" description="立体声兼容性最好；保持原始可保留5.1或7.1环绕声。">
                <select value={parameters.channelLayout} disabled={['copy', 'disable'].includes(parameters.audioCodec)} onChange={(event) => onChange({ channelLayout: event.target.value })}>
                  <option value="source">保持原始</option>
                  <option value="1">单声道</option>
                  <option value="2">立体声</option>
                  <option value="6">5.1 声道</option>
                  <option value="8">7.1 声道</option>
                </select>
              </Field>
              <Field label="响度标准化" description="分析并调整整体响度，适合对白、播客以及音量差异较大的批量素材。">
                <label className="switch-row"><input type="checkbox" disabled={['copy', 'disable'].includes(parameters.audioCodec)} checked={parameters.audioNormalize} onChange={(event) => onChange({ audioNormalize: event.target.checked })} /><span />{parameters.audioNormalize ? '开启' : '关闭'}</label>
              </Field>
            </div>
            </>
          )}

          {activeTab === 'subtitle' && (
            <div className="parameter-grid">
              <Field label="字幕处理" description="软字幕可在播放器中开关；当前版本支持保留或移除字幕，不支持烧录。">
                <select value={parameters.subtitleMode} onChange={(event) => onChange({ subtitleMode: event.target.value as TaskParameters['subtitleMode'] })}>
                  <option value="copy">保留为软字幕</option>
                  <option value="burn" disabled>烧录到画面（暂未支持）</option>
                  <option value="disable">不输出字幕</option>
                </select>
              </Field>
              <div className="empty-parameter-note">
                <Info size={18} />
                <div><strong>添加外置字幕或设置轨道语言</strong><p>使用 MKV 资源编辑，可追加 SRT、ASS 字幕，设置名称、语言和默认轨道。当前页用于批量保留视频内已有的字幕。</p><button type="button" className="text-button" onClick={() => onSelectFeature('mkv-workshop')}>打开 MKV 封装编辑<ArrowRight size={14} /></button></div>
              </div>
            </div>
          )}

          {activeTab === 'filter' && (
            <div className="parameter-grid">
              <Field label="反交错" description="将隔行扫描画面转换为逐行画面；普通逐行视频不需要开启。">
                <label className="switch-row"><input type="checkbox" disabled={['copy', 'disable'].includes(parameters.videoCodec)} checked={parameters.deinterlace} onChange={(event) => onChange({ deinterlace: event.target.checked })} /><span />{parameters.deinterlace ? '开启' : '关闭'}</label>
              </Field>
              <div className="empty-parameter-note">
                <Info size={18} />
                <div><strong>尺寸与帧率在“视频”中调整</strong><p>流复制模式无法使用画面滤镜，请先选择视频编码器。可视化裁剪、旋转、水印和色调映射暂未提供。</p></div>
              </div>
            </div>
          )}

          {activeTab === 'output' && (
            <>
            <div className="panel-output-location"><FolderOutput size={18} /><div><strong>{task ? '所选任务输出目录' : '新任务输出目录'}</strong><span title={outputDirectory}>{outputDirectory || '源文件所在目录'}</span></div><button className="soft-button" onClick={onOutputDirectory}>更改目录</button></div>
            {mkvToolMode ? <div className="parameter-grid">
              {activeEngine === 'mkvmerge' && (
                <Field label="MKV 文件名后缀" description="添加到第一个输入文件名之后；MKV 封装固定输出 .mkv 容器。">
                  <input value={parameters.outputSuffix} placeholder="例如 _muxed" onChange={(event) => onChange({ outputSuffix: event.target.value })} />
                </Field>
              )}
              <Field label="允许覆盖" description="关闭时遇到同名输出会停止；开启后 MKVToolNix 可以替换已有目标。">
                <label className="switch-row"><input type="checkbox" checked={parameters.overwrite} onChange={(event) => onChange({ overwrite: event.target.checked })} /><span />{parameters.overwrite ? '允许覆盖' : '安全模式'}</label>
              </Field>
              <Field label="保留文件时间" description="处理成功后，将源 MKV 的访问时间和修改时间复制到新文件或提取轨道。">
                <label className="switch-row"><input type="checkbox" checked={parameters.preserveTimestamp} onChange={(event) => onChange({ preserveTimestamp: event.target.checked })} /><span />{parameters.preserveTimestamp ? '开启' : '关闭'}</label>
              </Field>
              <div className="empty-parameter-note">
                <Info size={18} />
                <div><strong>{activeEngine === 'mkvextract' ? '每条轨道单独输出' : '保持原始编码重新封装'}</strong><p>{activeEngine === 'mkvextract' ? '文件名和扩展名按轨道 ID、语言、名称与编码自动生成，可在“输入 / 轨道”页预览。' : 'mkvmerge 只改容器和轨道元数据，不会重新编码视频、音频或字幕。'}</p></div>
              </div>
            </div> : <div className="parameter-grid">
              <Field label="输出格式" description="容器决定可容纳的音视频和字幕类型；MKV最灵活，MP4兼容性最好。">
                <select value={parameters.outputFormat} onChange={(event) => onChange({ outputFormat: event.target.value, ...(featureId === 'audio-tools' ? { audioCodec: ({ flac: 'flac', mp3: 'libmp3lame', wav: 'pcm_s16le', mka: 'copy' } as Record<string, string>)[event.target.value], videoCodec: 'disable', subtitleMode: 'disable', ...(event.target.value === 'mka' ? { audioNormalize: false } : {}) } : {}) })}>
                  {(featureId === 'gif-image' ? [parameters.outputFormat] : featureId === 'audio-tools' ? ['flac', 'mp3', 'wav', 'mka'] : featureId === 'subtitle-watermark' ? ['mkv'] : ['mp4', 'mkv', 'mov', 'webm', 'avi', 'source']).map((value) => <option key={value} value={value}>{value === 'source' ? '跟随源格式' : value.toUpperCase()}</option>)}
                </select>
              </Field>
              <Field label="文件名后缀" description="添加到源文件名之后，能够避免与源文件同名。">
                <input value={parameters.outputSuffix} placeholder="例如 _converted" onChange={(event) => onChange({ outputSuffix: event.target.value })} />
              </Field>
              <Field label="允许覆盖" description="关闭时FFmpeg会在目标已存在时停止，避免误删原文件或已有输出。">
                <label className="switch-row"><input type="checkbox" checked={parameters.overwrite} onChange={(event) => onChange({ overwrite: event.target.checked })} /><span />{parameters.overwrite ? '允许覆盖' : '安全模式'}</label>
              </Field>
            </div>}
            </>
          )}

          {activeTab === 'advanced' && (
            mkvToolMode ? <div className="mkv-command-layout">
              <div className="empty-parameter-note">
                <Info size={18} />
                <div><strong>结构化 MKVToolNix 命令</strong><p>所有轨道参数都由界面生成并以参数数组执行，不经过命令行 shell；高级自定义参数不会混入 MKV 任务。</p></div>
              </div>
              <div className="command-preview">
                <div><span>生成的命令</span><button type="button" onClick={copyCommand} disabled={!commandPreview}>{copied ? <Check size={15} /> : <Clipboard size={15} />}{copied ? '已复制' : '复制'}</button></div>
                <code>{commandPreview ?? '添加或选中任务后，在这里显示完整命令。'}</code>
              </div>
            </div> : <div className="advanced-layout">
              <div className="parameter-grid advanced-fields">
                <Field label="输入前参数" description="放在输入文件之前，例如探测、硬件解码或读取相关参数。" wide>
                  <input value={parameters.customInputArgs} placeholder="高级用户可填写" onChange={(event) => onChange({ customInputArgs: event.target.value })} />
                </Field>
                <Field label="视频附加参数" description="放在视频编码参数区域，不会自动检查第三方编码器私有选项。" wide>
                  <input value={parameters.customVideoArgs} placeholder="例如 -tune animation" onChange={(event) => onChange({ customVideoArgs: event.target.value })} />
                </Field>
                <Field label="音频附加参数" description="放在音频编码参数区域。" wide>
                  <input value={parameters.customAudioArgs} placeholder="高级用户可填写" onChange={(event) => onChange({ customAudioArgs: event.target.value })} />
                </Field>
                <Field label="输出前参数" description="放在最终输出路径之前，例如元数据或封装器参数。" wide>
                  <input value={parameters.customOutputArgs} placeholder="例如 -map_metadata 0" onChange={(event) => onChange({ customOutputArgs: event.target.value })} />
                </Field>
              </div>
              <div className="command-preview">
                <div><span>生成的命令</span><button type="button" onClick={copyCommand} disabled={!commandPreview}>{copied ? <Check size={15} /> : <Clipboard size={15} />}{copied ? '已复制' : '复制'}</button></div>
                <code>{commandPreview ?? '添加或选中任务后，在这里显示完整命令。'}</code>
              </div>
            </div>
          )}
          </fieldset>
        </div>
      )}
    </section>
    </>
  );
}
