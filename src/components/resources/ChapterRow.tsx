import { Languages, Plus, Trash2 } from 'lucide-react';
import type { CSSProperties } from 'react';
import { LIMITS } from '../../../shared/limits';
import type { MkvChapterAtom, MkvChapterDisplay } from '../../../shared/types';
import { addChildChapter, newDisplay, patchDisplay, removeDisplay } from '../../domain/chapters';
import { ChapterTranslation } from './ChapterTranslation';
import { FlagButton } from './FlagButton';
import { LabeledInput } from './LabeledInput';
import { useLanguageField } from './useLanguageField';

const INDENT_PX = 16;
const DEEPEST_INDENT = 8;

function indentStyle(depth: number): CSSProperties {
  return { '--chapter-depth': depth, '--chapter-indent': `${Math.min(depth, DEEPEST_INDENT) * INDENT_PX}px` } as CSSProperties;
}

interface ChapterRowProps {
  chapter: MkvChapterAtom;
  depth: number;
  /** Changes this chapter or one below it, addressed by key. */
  onChange: (key: string, change: (chapter: MkvChapterAtom) => MkvChapterAtom) => void;
  onRemove: (key: string) => void;
}

/** One chapter with its titles in other languages, followed by its nested chapters. */
export function ChapterRow({ chapter, depth, onChange, onRemove }: ChapterRowProps) {
  const [mainTitle = newDisplay(), ...translations] = chapter.displays;
  const change = (edit: (chapter: MkvChapterAtom) => MkvChapterAtom) => onChange(chapter.key, edit);
  const patch = (changes: Partial<MkvChapterAtom>) => change((current) => ({ ...current, ...changes }));
  const patchMainTitle = (changes: Partial<MkvChapterDisplay>) => change((current) => (
    current.displays.length ? patchDisplay(current, mainTitle.key, changes) : { ...current, displays: [{ ...mainTitle, ...changes }] }
  ));
  const { onFocus, changeLanguage } = useLanguageField(mainTitle, patchMainTitle);
  const addTranslation = () => patch({ displays: [...chapter.displays, newDisplay()] });
  const indent = indentStyle(depth);

  return (
    <>
      <div className="chapter-row" style={indent}>
        <div className="chapter-level" title={`层级 ${depth + 1}`}><span>{depth + 1}</span></div>
        <LabeledInput label="开始时间" value={chapter.start} placeholder="00:00:00.000" onChange={(start) => patch({ start })} />
        <LabeledInput label="结束时间（可空）" value={chapter.end ?? ''} placeholder="由下一章决定" onChange={(end) => patch({ end })} />
        <LabeledInput
          className="chapter-title"
          label="章节标题"
          value={mainTitle.title}
          maxLength={LIMITS.chapterTitleLength}
          onChange={(title) => patchMainTitle({ title })}
        />
        <LabeledInput
          className="chapter-language"
          label="语言"
          value={mainTitle.language}
          maxLength={LIMITS.languageTagLength}
          placeholder="eng"
          onFocus={onFocus}
          onChange={changeLanguage}
        />
        <div className="chapter-flags">
          <FlagButton
            label="启用"
            title="启用：播放器可以显示和跳转到该章节。"
            active={chapter.enabled}
            onToggle={(enabled) => patch({ enabled })}
          />
          <FlagButton
            label="隐藏"
            title="隐藏：章节保留在文件中，但播放器通常不会列出。"
            active={chapter.hidden}
            onToggle={(hidden) => patch({ hidden })}
          />
        </div>
        <div className="chapter-actions">
          <button type="button" title="增加另一种语言的章节标题" onClick={addTranslation}><Languages size={13} /></button>
          <button type="button" title="增加下级章节" onClick={() => change(addChildChapter)}><Plus size={13} /></button>
          <button type="button" className="danger-icon" title="从输出章节中删除" onClick={() => onRemove(chapter.key)}><Trash2 size={13} /></button>
        </div>
      </div>
      {translations.map((display) => (
        <ChapterTranslation
          key={display.key}
          display={display}
          indent={indent}
          onChange={(changes) => change((current) => patchDisplay(current, display.key, changes))}
          onRemove={() => change((current) => removeDisplay(current, display.key))}
        />
      ))}
      {chapter.children.map((child) => (
        <ChapterRow key={child.key} chapter={child} depth={depth + 1} onChange={onChange} onRemove={onRemove} />
      ))}
    </>
  );
}
