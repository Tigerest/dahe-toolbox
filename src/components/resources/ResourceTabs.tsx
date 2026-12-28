import { ListTree, Paperclip, Video, type LucideIcon } from 'lucide-react';
import type { MediaTask } from '../../../shared/types';
import { countChapters } from '../../domain/chapters';
import type { ResourceView } from '../../domain/windowSizing';

interface ResourceTab {
  view: ResourceView;
  label: string;
  hint: string;
  icon: LucideIcon;
  count: (task: MediaTask) => number;
}

const RESOURCE_TABS: ResourceTab[] = [
  {
    view: 'tracks',
    label: '轨道',
    hint: '选择写入的媒体轨并编辑播放器显示信息。',
    icon: Video,
    count: (task) => task.trackOptions?.length ?? 0,
  },
  {
    view: 'attachments',
    label: '附件',
    hint: '保留、删除、替换或新增字体、封面等附件。',
    icon: Paperclip,
    count: (task) => task.attachmentOptions?.length ?? 0,
  },
  {
    view: 'chapters',
    label: '章节',
    hint: '编辑章节层级、时间、标题、语言和显示标记。',
    icon: ListTree,
    count: (task) => countChapters(task.chapterEditions),
  },
];

interface ResourceTabsProps {
  task: MediaTask;
  view: ResourceView;
  onViewChange: (view: ResourceView) => void;
}

export function ResourceTabs({ task, view, onViewChange }: ResourceTabsProps) {
  return (
    <div className="resource-tabs" role="tablist" aria-label="MKV 资源类型">
      {RESOURCE_TABS.map(({ view: tabView, label, icon: Icon, count }) => (
        <button
          type="button"
          role="tab"
          key={tabView}
          aria-selected={view === tabView}
          className={view === tabView ? 'is-active' : ''}
          onClick={() => onViewChange(tabView)}
        >
          <Icon size={14} />{label} <b>{count(task)}</b>
        </button>
      ))}
      <span>{RESOURCE_TABS.find((tab) => tab.view === view)?.hint}</span>
    </div>
  );
}
