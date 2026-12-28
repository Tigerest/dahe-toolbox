import { Cpu, PackageCheck, RefreshCw, X } from 'lucide-react';
import { HARDWARE_ENCODERS } from '../../../shared/encoders';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';
import { EngineCard } from './EngineCard';
import { HardwareCard } from './HardwareCard';
import { useDialogKeyboard } from './useDialogKeyboard';

export function EngineDiagnostics({ onClose }: { onClose: () => void }) {
  const { capabilities, desktop, engineCheck, engines } = useWorkspaceState();
  const actions = useWorkspaceActions();
  const { dialogRef, initialFocusRef } = useDialogKeyboard(onClose);
  const checking = engineCheck !== 'done';
  return (
    <div
      className="modal-backdrop no-drag"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={dialogRef}
        className="diagnostics-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="diagnostics-title"
      >
        <header>
          <div className="diagnostics-icon"><Cpu size={20} /></div>
          <div><h2 id="diagnostics-title">核心与硬件检测</h2><p>实际启动编码器做可用性测试，而不是只检查名称。</p></div>
          <button ref={initialFocusRef} type="button" onClick={onClose} title="关闭" aria-label="关闭核心检测"><X size={18} /></button>
        </header>

        <div className="diagnostics-body">
          <div className="diagnostics-help">
            <p>内置核心负责媒体处理；mpv 仅用于预览，缺少它不影响导出。安装或调整运行环境后，可以重新检测。</p>
            <button className="soft-button" onClick={() => void actions.refreshEngines()} disabled={checking || !desktop}>
              <RefreshCw size={14} />{checking ? '正在检测…' : '重新检测'}
            </button>
          </div>
          <div className="diagnostics-section-title"><PackageCheck size={15} />运行核心</div>
          <div className="engine-grid">
            {engines.map((engine) => <EngineCard key={engine.name} engine={engine} />)}
          </div>

          <div className="diagnostics-section-title"><Cpu size={15} />硬件编码器</div>
          <p className="hardware-explanation">使用 1280×720 视频帧实际测试。只需要对应显卡的编码器可用，其他厂商显示不可用属于正常情况；MKV 封装和轨道提取不需要硬件编码器。</p>
          {capabilities?.error && <div className="parameter-notice is-warning">{capabilities.error}</div>}
          <div className="hardware-grid">
            {HARDWARE_ENCODERS.map((encoder) => (
              <HardwareCard
                key={encoder.id}
                encoder={encoder}
                status={capabilities?.hardware[encoder.id]}
                refreshing={engineCheck === 'checking'}
              />
            ))}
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
