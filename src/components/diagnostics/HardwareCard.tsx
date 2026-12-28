import { CheckCircle2, CircleX } from 'lucide-react';
import type { HARDWARE_ENCODERS } from '../../../shared/encoders';
import type { HardwareStatus } from '../../../shared/ipc';
import { explainHardwareError } from './messages';

interface HardwareCardProps {
  encoder: (typeof HARDWARE_ENCODERS)[number];
  status?: HardwareStatus;
  refreshing: boolean;
}

function describe(status: HardwareStatus | undefined, refreshing: boolean): string {
  if (refreshing) return '正在重新检测…';
  if (!status) return '等待检测结果';
  if (status.available) return '初始化成功 · 可用';
  return status.compiled ? explainHardwareError(status.error) : '当前 FFmpeg 核心未包含';
}

export function HardwareCard({ encoder, status, refreshing }: HardwareCardProps) {
  return (
    <div className={`hardware-card ${status?.available ? 'is-ready' : ''}`} data-encoder={encoder.id}>
      {status?.available ? <CheckCircle2 size={15} /> : <CircleX size={15} />}
      <div>
        <strong>{encoder.statusLabel}</strong>
        <span>{describe(status, refreshing)}</span>
        {status?.error && (
          <details className="hardware-details"><summary>查看检测日志</summary><pre>{status.error}</pre></details>
        )}
      </div>
    </div>
  );
}
