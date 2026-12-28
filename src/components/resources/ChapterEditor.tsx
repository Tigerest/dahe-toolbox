import { ListTree, Plus } from 'lucide-react';
import type { MediaTask, MkvChapterEdition } from '../../../shared/types';
import { countChapters, newEdition } from '../../domain/chapters';
import { useWorkspaceActions } from '../../state/context';
import { ChapterEditionSection } from './ChapterEditionSection';

export function ChapterEditor({ task }: { task: MediaTask }) {
  const { changeChapters } = useWorkspaceActions();
  const editions = task.chapterEditions ?? [];
  const change = (next: MkvChapterEdition[]) => changeChapters(task.id, next);
  const addEdition = () => change([...editions, newEdition(editions.length === 0)]);
  return (
    <div className="chapter-editor">
      <div className="resource-toolbar">
        <div>
          <strong>{editions.length} 个版本 · {countChapters(editions)} 个章节</strong>
          <span>时间支持 HH:MM:SS.mmm；留空结束时间时由后续章节或媒体结尾决定。</span>
        </div>
        <button type="button" onClick={addEdition}><Plus size={14} />添加章节版本</button>
      </div>
      {editions.length === 0 ? (
        <div className="resource-empty">
          <ListTree size={22} />
          <strong>输出 MKV 将不包含章节</strong>
          <span>添加章节版本后可建立普通章节与嵌套子章节。</span>
          <button type="button" onClick={addEdition}><Plus size={14} />创建第一章</button>
        </div>
      ) : editions.map((edition, index) => (
        <ChapterEditionSection key={edition.key} edition={edition} number={index + 1} editions={editions} onChange={change} />
      ))}
    </div>
  );
}
