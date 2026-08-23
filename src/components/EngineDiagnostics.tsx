import { CheckCircle2, CircleX, Cpu, PackageCheck, X } from 'lucide-react';
import { useEffect } from 'react';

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
  onClose: () => void;
}

function conciseError(value?: string): string {
  if (!value) return '未检测到可用运行环境';
  return value.split(/\r?\n/).filter(Boolean).slice(0, 2).join(' ');
}

export function EngineDiagnostics({ engines, capabilities, onClose }: EngineDiagnosticsProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop no-drag" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="diagnostics-dialog" role="dialog" aria-modal="true" aria-labelledby="diagnostics-title">
        <header>
          <div className="diagnostics-icon"><Cpu size={20} /></div>
          <div><h2 id="diagnostics-title">核心与硬件检测</h2><p>实际启动编码器做可用性测试，而不是只检查名称。</p></div>
          <button type="button" onClick={onClose} title="关闭"><X size={18} /></button>
        </header>

        <div className="diagnostics-body">
          <div className="diagnostics-section-title"><PackageCheck size={15} />运行核心</div>
          <div className="engine-grid">
            {engines.map((engine) => (
              <div className={`engine-card is-${engine.state}`} key={engine.name}>
                {engine.state === 'ready' ? <CheckCircle2 size={16} /> : <CircleX size={16} />}
                <div>
                  <strong>{engine.name}</strong>
                  <span>{engine.state === 'ready' ? `${engine.source === 'bundled' ? '内置核心' : '系统核心'} · 可用` : '未安装或启动失败'}</span>
                  <small title={engine.version ?? engine.error}>{engine.version ?? conciseError(engine.error)}</small>
                </div>
              </div>
            ))}
          </div>

          <div className="diagnostics-section-title"><Cpu size={15} />硬件编码器</div>
          <div className="hardware-grid">
            {Object.entries(capabilities?.hardware ?? hardwareLabels).map(([name, state]) => {
              const status = typeof state === 'object' && 'available' in state ? state : undefined;
              return (
                <div className={`hardware-card ${status?.available ? 'is-ready' : ''}`} key={name} title={status?.error}>
                  {status?.available ? <CheckCircle2 size={15} /> : <CircleX size={15} />}
                  <div><strong>{hardwareLabels[name] ?? name}</strong><span>{status?.available ? '初始化成功' : status?.compiled ? '已编译，但当前不可用' : '核心未包含'}</span></div>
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
