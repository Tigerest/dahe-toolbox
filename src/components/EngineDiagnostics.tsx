import { CheckCircle2, CircleX, Cpu, PackageCheck, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

const engineDescriptions: Record<string, string> = {
  ffmpeg: '转码、剪切、音频与图像处理',
  ffprobe: '读取媒体信息与时长',
  mpv: '可选：预览输入文件',
  mkvmerge: 'MKV 轨道、附件与章节封装',
  mkvextract: '轨道提取与章节读取',
  mkvpropedit: 'MKV 元数据与资源处理',
};

const hardwareLabels: Record<string, string> = {
  h264_nvenc: 'NVIDIA H.264',
  hevc_nvenc: 'NVIDIA H.265',
  h264_qsv: 'Intel H.264',
  hevc_qsv: 'Intel H.265',
  h264_amf: 'AMD H.264',
  hevc_amf: 'AMD H.265',
};

interface EngineDiagnosticsProps {
  engines: DesktopEngineStatus[];
  capabilities?: FfmpegCapabilities;
  checking: boolean;
  onRefresh: () => void;
  onClose: () => void;
}

function conciseError(value?: string): string {
  if (!value) return '未检测到可用运行环境';
  return value.split(/\r?\n/).filter(Boolean).slice(0, 2).join(' ');
}

function hardwareExplanation(error?: string): string {
  if (!error) return '初始化未成功，可展开日志查看原因';
  if (/dimensions?.*(minimum|less than)|width.*height.*not supported/i.test(error)) return '测试画面尺寸不被编码器接受';
  if (/MFX session|mfx implementation/i.test(error)) return '未找到可用的 Intel 编码设备或运行环境';
  if (/amfrt.*(failed|cannot)|AMF.*DLL|DLL amfrt/i.test(error)) return '未找到 AMD AMF 运行库';
  if (/No capable devices|No NVENC capable/i.test(error)) return '未找到支持 NVENC 的 NVIDIA 编码设备';
  if (/driver.*(required|minimum|support)|required.*driver/i.test(error)) return '驱动版本不满足编码器要求，请查看日志';
  if (/检测超时/.test(error)) return '初始化超时，请重新检测';
  return '初始化失败，请展开日志查看具体原因';
}

export function EngineDiagnostics({ engines, capabilities, checking, onRefresh, onClose }: EngineDiagnosticsProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLButtonElement>('button[aria-label="关闭核心检测"]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab') {
        const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]') ?? [])];
        const first = controls[0]; const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => { window.removeEventListener('keydown', onKeyDown); previous?.focus(); };
  }, []);

  return (
    <div className="modal-backdrop no-drag" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section ref={dialogRef} className="diagnostics-dialog" role="dialog" aria-modal="true" aria-labelledby="diagnostics-title">
        <header>
          <div className="diagnostics-icon"><Cpu size={20} /></div>
          <div><h2 id="diagnostics-title">核心与硬件检测</h2><p>实际启动编码器做可用性测试，而不是只检查名称。</p></div>
          <button type="button" onClick={onClose} title="关闭" aria-label="关闭核心检测"><X size={18} /></button>
        </header>

        <div className="diagnostics-body">
          <div className="diagnostics-help"><p>内置核心负责媒体处理；mpv 仅用于预览，缺少它不影响导出。安装或调整运行环境后，可以重新检测。</p><button className="soft-button" onClick={onRefresh} disabled={checking || !window.desktopApi}><RefreshCw size={14} />{checking ? '正在检测…' : '重新检测'}</button></div>
          <div className="diagnostics-section-title"><PackageCheck size={15} />运行核心</div>
          <div className="engine-grid">
            {engines.map((engine) => (
              <div className={`engine-card is-${engine.state}`} key={engine.name}>
                {engine.state === 'ready' ? <CheckCircle2 size={16} /> : <CircleX size={16} />}
                <div>
                  <strong>{engine.name}</strong>
                  <span className="engine-purpose">{engineDescriptions[engine.name]}</span>
                  <span>{engine.state === 'ready' ? `${engine.source === 'bundled' ? '内置核心' : '系统核心'} · 可用` : '未安装或启动失败'}</span>
                  <small title={engine.version ?? engine.error}>{engine.version ?? conciseError(engine.error)}</small>
                </div>
              </div>
            ))}
          </div>

          <div className="diagnostics-section-title"><Cpu size={15} />硬件编码器</div>
          <p className="hardware-explanation">使用 1280×720 视频帧实际测试。只需要对应显卡的编码器可用，其他厂商显示不可用属于正常情况；MKV 封装和轨道提取不需要硬件编码器。</p>
          {capabilities?.error && <div className="parameter-notice is-warning">{capabilities.error}</div>}
          <div className="hardware-grid">
            {Object.entries(hardwareLabels).map(([name]) => {
              const status = capabilities?.hardware[name];
              return (
                <div className={`hardware-card ${status?.available ? 'is-ready' : ''}`} key={name} data-encoder={name}>
                  {status?.available ? <CheckCircle2 size={15} /> : <CircleX size={15} />}
                  <div><strong>{hardwareLabels[name] ?? name}</strong><span>{checking ? '正在重新检测…' : !status ? '等待检测结果' : status.available ? '初始化成功 · 可用' : status.compiled ? hardwareExplanation(status.error) : '当前 FFmpeg 核心未包含'}</span>{status?.error && <details className="hardware-details"><summary>查看检测日志</summary><pre>{status.error}</pre></details>}</div>
                </div>
              );
            })}
          </div>

          <div className="fallback-note">
            <strong>安全降级策略</strong>
            <span>硬件编码在任务启动前再次核对；不可用时 H.264 自动改用 libx264，H.265 自动改用 libx265，并在界面提示。</span>
          </div>
        </div>
      </section>
    </div>
  );
}
