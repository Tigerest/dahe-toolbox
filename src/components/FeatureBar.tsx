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

interface FeatureBarProps {
  selected: FeatureId | null;
  onSelect: (id: FeatureId) => void;
}

export function FeatureBar({ selected, onSelect }: FeatureBarProps) {
  return (
    <nav className="feature-bar" aria-label="选择处理功能">
      <div className="feature-bar-label">选择功能</div>
      <div className="feature-scroll">
        {FEATURES.map((feature) => {
          const Icon = icons[feature.id];
          return (
            <button
              type="button"
              key={feature.id}
              className={`feature-button ${selected === feature.id ? 'is-active' : ''}`}
              onClick={() => onSelect(feature.id)}
              title={feature.description}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{feature.shortName}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

