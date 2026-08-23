import { describe, expect, it } from 'vitest';
import { attachmentMetadataChanged, safeAttachmentMime, serializeChapterXml } from './mkvResources';

describe('MKV resource editing', () => {
  it('serializes nested and multi-language chapters in MKVToolNix XML format', () => {
    const xml = serializeChapterXml([{ key: 'edition', sourceIndex: 0, uid: '99', defaultEdition: true, hidden: false, ordered: false, chapters: [{
      key: 'chapter', uid: '7', start: '0:01:02.25', end: '00:01:05.000', hidden: false, enabled: true,
      displays: [
        { key: 'zh', title: 'A & B <开场>', language: 'chi', languageIetf: 'zh-Hans' },
        { key: 'en', title: 'Opening', language: 'eng' },
      ],
      children: [{ key: 'child', start: '00:01:03.000', hidden: true, enabled: false, displays: [{ key: 'child-title', title: '子章节', language: 'chi' }], children: [] }],
    }] }]);
    expect(xml).toContain('<ChapterTimeStart>00:01:02.250000000</ChapterTimeStart>');
    expect(xml).toContain('A &amp; B &lt;开场&gt;');
    expect(xml).toContain('<ChapLanguageIETF>zh-Hans</ChapLanguageIETF>');
    expect(xml.match(/<ChapterAtom>/g)).toHaveLength(2);
  });

  it('rejects invalid or reversed chapter times', () => {
    expect(() => serializeChapterXml([{ key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [{ key: 'chapter', start: 'bad', hidden: false, enabled: true, displays: [{ key: 'title', title: 'X', language: 'eng' }], children: [] }] }])).toThrow(/时间格式无效/);
    expect(() => serializeChapterXml([{ key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [{ key: 'chapter', start: '00:00:02', end: '00:00:01', hidden: false, enabled: true, displays: [{ key: 'title', title: 'X', language: 'eng' }], children: [] }] }])).toThrow(/结束时间必须晚于/);
  });

  it('detects metadata edits and normalizes unsafe MIME values', () => {
    const attachment = { key: 'a', sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: 'new.ttf', contentType: 'font/ttf', size: 12, description: '', originalFileName: 'old.ttf', originalContentType: 'font/ttf', originalDescription: '' };
    expect(attachmentMetadataChanged(attachment)).toBe(true);
    expect(safeAttachmentMime('bad mime')).toBe('application/octet-stream');
  });
});
