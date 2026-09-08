import {
  AudioLines,
  Captions,
  Combine,
  Film,
  Images,
  PackageOpen,
  Scissors,
  SplitSquareVertical,
} from 'lucide-react';
import { FEATURES } from '../domain/features';
import type { FeatureId } from '../domain/types';

const icons = {
  'video-transcode': Film,
  'lossless-trim': Scissors,
  'video-merge': Combine,
  'audio-tools': AudioLines,
  'subtitle-watermark': Captions,
  'mkv-workshop': PackageOpen,
  'track-extract': SplitSquareVertical,
  'gif-image': Images,
} as const;

const groupLabels: Partial<Record<FeatureId, string>> = {
  'video-transcode': '视频处理', 'audio-tools': '音频与字幕', 'mkv-workshop': 'MKV 工具', 'gif-image': '图片工具',
};

interface FeatureBarProps {
  selected: FeatureId | null;
  onSelect: (id: FeatureId) => void;
}

export function FeatureBar({ selected, onSelect }: FeatureBarProps) {
  return (
    <nav className="feature-bar" aria-label="选择处理功能">
      <div className="feature-bar-label">媒体工具 <span>01 / 选择功能</span></div>
      <div className="feature-scroll">
        {FEATURES.map((feature) => {
          const Icon = icons[feature.id];
          return (
            <div className="feature-entry" key={feature.id}>
            {groupLabels[feature.id] && <div className="feature-group-label">{groupLabels[feature.id]}</div>}
            <button
              type="button"
              className={`feature-button ${selected === feature.id ? 'is-active' : ''}`}
              onClick={() => onSelect(feature.id)}
              aria-pressed={selected === feature.id}
              title={feature.description}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{feature.id === 'mkv-workshop' ? 'MKV 封装编辑' : feature.shortName}</span>
            </button>
            </div>
          );
        })}
      </div>
      <div className="sidebar-note"><strong>本地处理 · 独立队列</strong><span>添加文件后先检查参数，<br />点击开始才会处理。</span></div>
    </nav>
  );
}
