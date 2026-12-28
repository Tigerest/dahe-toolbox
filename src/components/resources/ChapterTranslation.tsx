import { Languages, Trash2 } from 'lucide-react';
import type { CSSProperties } from 'react';
import { LIMITS } from '../../../shared/limits';
import type { MkvChapterDisplay } from '../../../shared/types';
import { useLanguageField } from './useLanguageField';

interface ChapterTranslationProps {
  display: MkvChapterDisplay;
  indent: CSSProperties;
  onChange: (patch: Partial<MkvChapterDisplay>) => void;
  onRemove: () => void;
}

/** The title of a chapter in one more language. */
export function ChapterTranslation({ display, indent, onChange, onRemove }: ChapterTranslationProps) {
  const { onFocus, changeLanguage } = useLanguageField(display, onChange);
  return (
    <div className="chapter-translation" style={indent}>
      <Languages size={13} />
      <input
        value={display.title}
        maxLength={LIMITS.chapterTitleLength}
        aria-label="备用章节标题"
        placeholder="另一种语言的标题"
        onChange={(event) => onChange({ title: event.target.value })}
      />
      <input
        value={display.language}
        maxLength={LIMITS.languageTagLength}
        aria-label="备用章节语言"
        placeholder="eng"
        onFocus={onFocus}
        onChange={(event) => changeLanguage(event.target.value)}
      />
      <input
        value={display.languageIetf ?? ''}
        maxLength={LIMITS.languageTagLength}
        aria-label="IETF 语言标签"
        placeholder="zh-Hans（可空）"
        onChange={(event) => onChange({ languageIetf: event.target.value })}
      />
      <button type="button" title="删除这个语言标题" onClick={onRemove}><Trash2 size={12} /></button>
    </div>
  );
}
