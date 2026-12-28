import { describe, expect, it } from 'vitest';
import type { MkvChapterAtom, MkvChapterEdition } from '../../shared/types';
import { parseChapterXml, serializeChapterXml } from './chapterXml';

function chapter(changes: Partial<MkvChapterAtom> = {}): MkvChapterAtom {
  return { key: 'chapter', start: '00:00:00.000', hidden: false, enabled: true, displays: [{ key: 'title', title: 'X', language: 'eng' }], children: [], ...changes };
}

function edition(...chapters: MkvChapterAtom[]): MkvChapterEdition {
  return { key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters };
}

function titled(title: string): MkvChapterEdition {
  return edition(chapter({ displays: [{ key: 'title', title, language: 'chi' }] }));
}

const titleOf = (editions: MkvChapterEdition[]) => editions[0].chapters[0].displays[0].title;

describe('parseChapterXml', () => {
  it('parses nested, multi-language chapters', () => {
    const editions = parseChapterXml(`<?xml version="1.0"?><Chapters><EditionEntry><EditionUID>99</EditionUID><EditionFlagDefault>1</EditionFlagDefault><ChapterAtom><ChapterUID>7</ChapterUID><ChapterTimeStart>00:00:01.250000000</ChapterTimeStart><ChapterDisplay><ChapterString>开场</ChapterString><ChapterLanguage>chi</ChapterLanguage><ChapLanguageIETF>zh-Hans</ChapLanguageIETF></ChapterDisplay><ChapterDisplay><ChapterString>Opening</ChapterString><ChapterLanguage>eng</ChapterLanguage></ChapterDisplay><ChapterAtom><ChapterTimeStart>00:00:02.000000000</ChapterTimeStart><ChapterFlagEnabled>0</ChapterFlagEnabled><ChapterDisplay><ChapterString>子章节</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></ChapterAtom></EditionEntry></Chapters>`);
    expect(editions).toHaveLength(1);
    expect(editions[0]).toMatchObject({ uid: '99', defaultEdition: true });
    expect(editions[0].chapters[0].displays).toHaveLength(2);
    expect(editions[0].chapters[0].displays[0]).toMatchObject({ title: '开场', languageIetf: 'zh-Hans' });
    expect(editions[0].chapters[0].children[0]).toMatchObject({ enabled: false, start: '00:00:02.000000000' });
  });

  it('decodes titles once', () => {
    const xml = (title: string) => `<Chapters><EditionEntry><ChapterAtom><ChapterDisplay><ChapterString>${title}</ChapterString></ChapterDisplay></ChapterAtom></EditionEntry></Chapters>`;
    expect(titleOf(parseChapterXml(xml('Tom &amp; Jerry &lt;1&gt;')))).toBe('Tom & Jerry <1>');
    expect(titleOf(parseChapterXml(xml('&amp;lt;')))).toBe('&lt;');
    expect(titleOf(parseChapterXml(xml('&#31532;&#x4e00;&#x7ae0;')))).toBe('第一章');
  });

  it('never expands entities declared by the document', () => {
    const title = titleOf(parseChapterXml('<!DOCTYPE Chapters [<!ENTITY big "aaaaaaaaaa">]><Chapters><EditionEntry><ChapterAtom><ChapterDisplay><ChapterString>&big;&big;</ChapterString></ChapterDisplay></ChapterAtom></EditionEntry></Chapters>'));
    expect(title).toBe('&big;&big;');
  });

  it('returns nothing for an empty document', () => {
    expect(parseChapterXml(' \n')).toEqual([]);
  });
});

describe('serializeChapterXml', () => {
  it('writes nested and multi-language chapters in the MKVToolNix format', () => {
    const xml = serializeChapterXml([{ ...edition(chapter({
      uid: '7', start: '0:01:02.25', end: '00:01:05.000',
      displays: [
        { key: 'zh', title: 'A & B <开场>', language: 'chi', languageIetf: 'zh-Hans' },
        { key: 'en', title: 'Opening', language: 'eng' },
      ],
      children: [chapter({ key: 'child', start: '00:01:03.000', hidden: true, enabled: false })],
    })), uid: '99' }]);
    expect(xml).toContain('<ChapterTimeStart>00:01:02.250000000</ChapterTimeStart>');
    expect(xml).toContain('A &amp; B &lt;开场&gt;');
    expect(xml).toContain('<ChapLanguageIETF>zh-Hans</ChapLanguageIETF>');
    expect(xml.match(/<ChapterAtom>/g)).toHaveLength(2);
  });

  it('rejects invalid or reversed chapter times', () => {
    expect(() => serializeChapterXml([edition(chapter({ start: 'bad' }))])).toThrow(/时间格式无效/);
    expect(() => serializeChapterXml([edition(chapter({ start: '00:00:02', end: '00:00:01' }))])).toThrow(/结束时间不能早于/);
    expect(serializeChapterXml([edition(chapter({ start: '00:00:02', end: '00:00:02' }))])).toContain('<ChapterTimeEnd>00:00:02');
  });

  it.each(['Tom & Jerry <1>', '&lt; 不是 <', '&amp;amp;', '"引号" 与 \'撇号\'', ' 前后空格 '])('keeps the title %s through repeated edits', (title) => {
    const once = parseChapterXml(serializeChapterXml([titled(title)]));
    const twice = parseChapterXml(serializeChapterXml(once));
    expect(titleOf(once)).toBe(title);
    expect(titleOf(twice)).toBe(title);
  });
});
