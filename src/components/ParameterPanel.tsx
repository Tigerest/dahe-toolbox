import { Check, ChevronDown, ChevronUp, Clipboard, Info, RotateCcw } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { MediaTask, MkvAttachmentOption, MkvChapterEdition, MkvTrackOption, TaskEngine, TaskParameters } from '../domain/types';
import type { ResourceView } from '../domain/windowSizing';
import { TrackInspector } from './TrackInspector';

type ParameterTab = 'preset' | 'input' | 'video' | 'audio' | 'subtitle' | 'filter' | 'output' | 'advanced';

const tabs: Array<{ id: ParameterTab; label: string }> = [
  { id: 'preset', label: '预设' },
  { id: 'input', label: '输入 / 轨道' },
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
  return (
    <div className={`parameter-field ${wide ? 'is-wide' : ''}`}>
      <div className="field-heading">
        <label>{label}</label>
        <span className="help-dot" title={description}><Info size={13} /></span>
      </div>
      {children}
      <small>{description}</small>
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

  useEffect(() => setCopied(false), [commandPreview]);
  const activeEngine = task?.engine ?? engine;
  const mkvToolMode = activeEngine === 'mkvmerge' || activeEngine === 'mkvextract';
  const visibleTabs = mkvToolMode ? tabs.filter((tab) => ['preset', 'input', 'output', 'advanced'].includes(tab.id)) : tabs;
  useEffect(() => {
    if (mkvToolMode && !['preset', 'input', 'output', 'advanced'].includes(activeTab)) setActiveTab('input');
  }, [activeTab, mkvToolMode]);
  const effectiveResourceView = activeEngine === 'mkvextract' ? 'tracks' : resourceView;
  const resourceEditor = activeTab === 'input' && activeEngine === 'mkvmerge' && effectiveResourceView !== 'tracks';
  useEffect(() => {
    onLayoutChange({ resourceView: effectiveResourceView, panelExpanded: !collapsed, mkvEditor: mkvToolMode && activeTab === 'input' });
  }, [activeTab, collapsed, effectiveResourceView, mkvToolMode, onLayoutChange]);

  const copyCommand = async () => {
    if (!commandPreview) return;
    await navigator.clipboard.writeText(commandPreview);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <section className={`parameter-panel ${collapsed ? 'is-collapsed' : ''} ${resourceEditor ? 'is-resource-editor' : ''}`}>
      <div className="parameter-tabs">
        <div className="parameter-mode">
          <small>{modeLabel}</small>
          <strong>{presetName}</strong>
        </div>
        <div className="tabs-scroll">
          {visibleTabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              className={activeTab === tab.id ? 'is-active' : ''}
              onClick={() => { setActiveTab(tab.id); setCollapsed(false); }}
            >
              {tab.id === 'input' && mkvToolMode ? '输入 / 资源' : tab.label}
            </button>
          ))}
        </div>
        <button type="button" className="panel-icon-button" onClick={onReset} title="恢复当前预设">
          <RotateCcw size={15} />
        </button>
        <button type="button" className="panel-icon-button" onClick={() => setCollapsed((value) => !value)} title={collapsed ? '展开参数区' : '收起参数区'}>
          {collapsed ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
      </div>

      {!collapsed && (
        <div className="parameter-content" key={activeTab}>
          {activeTab === 'preset' && (
            <div className="preset-overview">
              <div className="preset-card primary-preset-card">
                <small>当前预设</small>
                <h3>{presetName}</h3>
                <p>{presetDescription}</p>
                <span>适用范围：{compatibility}</span>
              </div>
              <div className="impact-card">
                <span><small>画质倾向</small><b>{parameters.videoCodec === 'copy' ? '保持原始' : parameters.quality <= 20 ? '很高' : parameters.quality <= 25 ? '均衡' : '节省体积'}</b></span>
                <span><small>处理方式</small><b>{parameters.videoCodec === 'copy' ? '流复制' : '重新编码'}</b></span>
                <span><small>输出格式</small><b>{parameters.outputFormat.toUpperCase()}</b></span>
                <span><small>覆盖源文件</small><b>{parameters.overwrite ? '允许' : '禁止'}</b></span>
              </div>
              <div className="preset-tip">
                <Info size={18} />
                <div>
                  <strong>预设会在创建任务时生成独立快照</strong>
                  <p>之后切换或修改当前预设，不会改变已经加入列表的任务。</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'input' && (
            mkvToolMode ? (
              <TrackInspector
                task={task}
                multipleTasks={multipleTasks}
                view={effectiveResourceView}
                onViewChange={setResourceView}
                onChange={onTrackChange}
                onAttachmentChange={onAttachmentChange}
                onAddAttachments={onAddAttachments}
                onReplaceAttachment={onReplaceAttachment}
                onRemoveNewAttachment={onRemoveNewAttachment}
                onChaptersChange={onChaptersChange}
                onRetry={onRetryInspection}
              />
            ) : <div className="parameter-grid">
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
            </div>
          )}

          {activeTab === 'video' && (
            <div className="parameter-grid">
              <Field label="视频编码器" description="复制流速度最快；软件编码兼容性稳定；硬件编码速度更快。">
                <select value={parameters.videoCodec} onChange={(event) => onChange({ videoCodec: event.target.value })}>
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
            <div className="parameter-grid">
              <Field label="音频编码器" description="复制流不会损失音质；AAC兼容性好；FLAC适合无损保存。">
                <select value={parameters.audioCodec} onChange={(event) => onChange({ audioCodec: event.target.value })}>
                  <option value="copy">不重新编码</option>
                  <option value="disable">不输出音频</option>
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
          )}

          {activeTab === 'subtitle' && (
            <div className="parameter-grid">
              <Field label="字幕处理" description="软字幕可以开关；烧录字幕兼容所有播放器，但必须重新编码视频。">
                <select value={parameters.subtitleMode} onChange={(event) => onChange({ subtitleMode: event.target.value as TaskParameters['subtitleMode'] })}>
                  <option value="copy">保留为软字幕</option>
                  <option value="burn">烧录到画面</option>
                  <option value="disable">不输出字幕</option>
                </select>
              </Field>
              <div className="empty-parameter-note">
                <Info size={18} />
                <div><strong>轨道语言、名称、默认和强制标记</strong><p>添加文件并读取媒体轨道后，在“输入 / 轨道”页逐轨设置。</p></div>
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
                <div><strong>滤镜链编辑器将在这里展开</strong><p>裁剪、旋转、缩放、水印、字幕和色调映射将按照正确顺序组合。</p></div>
              </div>
            </div>
          )}

          {activeTab === 'output' && (
            mkvToolMode ? <div className="parameter-grid">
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
                <select value={parameters.outputFormat} onChange={(event) => onChange({ outputFormat: event.target.value })}>
                  {['mp4', 'mkv', 'mka', 'mks', 'mov', 'webm', 'avi', 'flac', 'mp3', 'wav', 'gif', 'jpg'].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
                  <option value="source">跟随源格式</option>
                </select>
              </Field>
              <Field label="文件名后缀" description="添加到源文件名之后，能够避免与源文件同名。">
                <input value={parameters.outputSuffix} placeholder="例如 _converted" onChange={(event) => onChange({ outputSuffix: event.target.value })} />
              </Field>
              <Field label="允许覆盖" description="关闭时FFmpeg会在目标已存在时停止，避免误删原文件或已有输出。">
                <label className="switch-row"><input type="checkbox" checked={parameters.overwrite} onChange={(event) => onChange({ overwrite: event.target.checked })} /><span />{parameters.overwrite ? '允许覆盖' : '安全模式'}</label>
              </Field>
            </div>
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
        </div>
      )}
    </section>
  );
}
