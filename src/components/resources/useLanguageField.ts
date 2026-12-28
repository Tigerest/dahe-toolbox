import { useRef } from 'react';
import type { MkvChapterDisplay } from '../../../shared/types';

/**
 * Handlers for the language field of a chapter title. mkvmerge prefers the IETF tag over the language,
 * so the tag of the old language is dropped. It comes back when the user restores the text it belongs to.
 */
export function useLanguageField(title: MkvChapterDisplay, onChange: (changes: Partial<MkvChapterDisplay>) => void) {
  const before = useRef<MkvChapterDisplay>(undefined);
  return {
    // A title without a tag has lost it here, perhaps before the user left the field for a moment.
    onFocus: () => { if (!before.current || title.languageIetf !== undefined) before.current = title; },
    changeLanguage: (language: string) => onChange({
      language,
      languageIetf: language === before.current?.language ? before.current.languageIetf : undefined,
    }),
  };
}
