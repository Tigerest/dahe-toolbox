import { CheckCircle2, CircleX } from 'lucide-react';
import type { EngineName, EngineStatus } from '../../../shared/ipc';
import { conciseError } from './messages';

const ENGINE_PURPOSES: Record<EngineName, string> = {
  ffmpeg: '转码、剪切、音频与图像处理',
  ffprobe: '读取媒体信息与时长',
  mpv: '可选：预览输入文件',
  mkvmerge: 'MKV 轨道、附件与章节封装',
  mkvextract: '轨道提取与章节读取',
  mkvpropedit: 'MKV 元数据与资源处理',
};

function availability(engine: EngineStatus): string {
  if (engine.state !== 'ready') return '未安装或启动失败';
  return `${engine.source === 'bundled' ? '内置核心' : '系统核心'} · 可用`;
}

export function EngineCard({ engine }: { engine: EngineStatus }) {
  return (
    <div className={`engine-card is-${engine.state}`}>
      {engine.state === 'ready' ? <CheckCircle2 size={16} /> : <CircleX size={16} />}
      <div>
        <strong>{engine.name}</strong>
        <span className="engine-purpose">{ENGINE_PURPOSES[engine.name]}</span>
        <span>{availability(engine)}</span>
        <small title={engine.version ?? engine.error}>{engine.version ?? conciseError(engine.error)}</small>
      </div>
    </div>
  );
}
