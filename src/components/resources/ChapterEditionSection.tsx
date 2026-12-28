import { ListTree, Plus, Trash2 } from 'lucide-react';
import type { MkvChapterEdition } from '../../../shared/types';
import { changeChapter, countChapters, newChapter, patchEdition, removeChapter } from '../../domain/chapters';
import { ChapterRow } from './ChapterRow';
import { FlagButton } from './FlagButton';

interface ChapterEditionSectionProps {
  edition: MkvChapterEdition;
  number: number;
  editions: MkvChapterEdition[];
  onChange: (editions: MkvChapterEdition[]) => void;
}

export function ChapterEditionSection({ edition, number, editions, onChange }: ChapterEditionSectionProps) {
  const patch = (changes: Partial<MkvChapterEdition>) => onChange(patchEdition(editions, edition.key, changes));
  const addChapter = () => patch({ chapters: [...edition.chapters, newChapter()] });
  const removeEdition = () => onChange(editions.filter((item) => item.key !== edition.key));
  return (
    <section className="chapter-edition">
      <header>
        <div>
          <ListTree size={14} />
          <strong>章节版本 {number}</strong>
          <span>{countChapters([edition])} 个条目</span>
        </div>
        <div className="edition-flags">
          <FlagButton
            label="默认"
            title="播放器默认显示这个章节版本。"
            active={edition.defaultEdition}
            onToggle={(defaultEdition) => patch({ defaultEdition })}
          />
          <FlagButton
            label="有序"
            title="有序章节允许按章节定义重排播放段；普通视频通常关闭。"
            active={edition.ordered}
            onToggle={(ordered) => patch({ ordered })}
          />
          <FlagButton
            label="隐藏"
            title="播放器通常不会显示隐藏的章节版本。"
            active={edition.hidden}
            onToggle={(hidden) => patch({ hidden })}
          />
          <button type="button" title="添加顶层章节" onClick={addChapter}><Plus size={13} /></button>
          <button type="button" className="danger-icon" title="删除整个章节版本" onClick={removeEdition}><Trash2 size={13} /></button>
        </div>
      </header>
      <div className="chapter-list">
        {edition.chapters.map((chapter) => (
          <ChapterRow
            key={chapter.key}
            chapter={chapter}
            depth={0}
            onChange={(key, change) => onChange(changeChapter(editions, key, change))}
            onRemove={(key) => onChange(removeChapter(editions, key))}
          />
        ))}
        {edition.chapters.length === 0 && (
          <button type="button" className="add-first-chapter" onClick={addChapter}><Plus size={13} />添加章节</button>
        )}
      </div>
    </section>
  );
}
