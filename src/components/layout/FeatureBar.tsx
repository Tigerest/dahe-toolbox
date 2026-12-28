import {
  AudioLines,
  Captions,
  Combine,
  Film,
  Images,
  PackageOpen,
  Scissors,
  SplitSquareVertical,
  type LucideIcon,
} from 'lucide-react';
import type { FeatureId } from '../../../shared/types';
import { FEATURE_UI } from '../../domain/featureUi';
import { FEATURES } from '../../domain/features';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

const FEATURE_ICONS: Record<FeatureId, LucideIcon> = {
  'video-transcode': Film,
  'lossless-trim': Scissors,
  'video-merge': Combine,
  'audio-tools': AudioLines,
  'subtitle-watermark': Captions,
  'mkv-workshop': PackageOpen,
  'track-extract': SplitSquareVertical,
  'gif-image': Images,
};

export function FeatureBar() {
  const { featureId } = useWorkspaceState();
  const actions = useWorkspaceActions();
  return (
    <nav className="feature-bar" aria-label="选择处理功能">
      <div className="feature-bar-label">媒体工具 <span>01 / 选择功能</span></div>
      <div className="feature-scroll">
        {FEATURES.map(({ id, description }) => {
          const Icon = FEATURE_ICONS[id];
          const { navGroup, navLabel } = FEATURE_UI[id];
          const active = id === featureId;
          return (
            <div className="feature-entry" key={id}>
              {navGroup && <div className="feature-group-label">{navGroup}</div>}
              <button
                type="button"
                className={`feature-button ${active ? 'is-active' : ''}`}
                onClick={() => actions.selectFeature(id)}
                aria-pressed={active}
                title={description}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{navLabel}</span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="sidebar-note">
        <strong>本地处理 · 独立队列</strong>
        <span>添加文件后先检查参数，<br />点击开始才会处理。</span>
      </div>
    </nav>
  );
}
