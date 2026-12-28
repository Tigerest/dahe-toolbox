import { XMLParser } from 'fast-xml-parser';
import { languageTag } from '../../shared/commands/mkvtoolnix';
import { LIMITS } from '../../shared/limits';
import type { MkvChapterAtom, MkvChapterDisplay, MkvChapterEdition } from '../../shared/types';
import { escapeXml, unescapeXml } from '../../shared/xmlText';
import { asList, asRecord, asText } from './untyped';

/** Reads and writes the chapter format of the MKVToolNix programs. */

const UNTITLED = '未命名章节';
const DEFAULT_LANGUAGE = 'eng';

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  // A document may declare entities that grow without limit, so `elementText` resolves the harmless ones itself.
  processEntities: false,
  trimValues: false,
});

// Reading

function elementText(value: unknown, fallback = ''): string {
  return asText(typeof value === 'string' ? unescapeXml(value) : value, fallback);
}

function elementFlag(value: unknown, fallback: boolean): boolean {
  const text = elementText(value).trim().toLowerCase();
  if (text === '1' || text === 'true') return true;
  if (text === '0' || text === 'false') return false;
  return fallback;
}

function parseDisplay(value: unknown, key: string, position: number): MkvChapterDisplay {
  const display = asRecord(value);
  return {
    key,
    title: elementText(display.ChapterString, `章节 ${position}`),
    language: elementText(asList(display.ChapterLanguage)[0]) || DEFAULT_LANGUAGE,
    languageIetf: elementText(asList(display.ChapLanguageIETF)[0]) || undefined,
    country: elementText(asList(display.ChapterCountry)[0]) || undefined,
  };
}

function parseAtom(value: unknown, key: string): MkvChapterAtom {
  const atom = asRecord(value);
  const displays = asList(atom.ChapterDisplay).slice(0, LIMITS.chapterDisplays)
    .map((display, index) => parseDisplay(display, `${key}:display:${index}`, index + 1));
  return {
    key,
    uid: elementText(atom.ChapterUID) || undefined,
    start: elementText(atom.ChapterTimeStart, '00:00:00.000000000'),
    end: elementText(atom.ChapterTimeEnd) || undefined,
    hidden: elementFlag(atom.ChapterFlagHidden, false),
    enabled: elementFlag(atom.ChapterFlagEnabled, true),
    displays: displays.length ? displays : [{ key: `${key}:display:0`, title: UNTITLED, language: DEFAULT_LANGUAGE }],
    children: asList(atom.ChapterAtom).slice(0, LIMITS.chapterChildren).map((child, index) => parseAtom(child, `${key}:child:${index}`)),
  };
}

function parseEdition(value: unknown, key: string): MkvChapterEdition {
  const edition = asRecord(value);
  return {
    key,
    sourceIndex: 0,
    uid: elementText(edition.EditionUID) || undefined,
    defaultEdition: elementFlag(edition.EditionFlagDefault, false),
    hidden: elementFlag(edition.EditionFlagHidden, false),
    ordered: elementFlag(edition.EditionFlagOrdered, false),
    chapters: asList(edition.ChapterAtom).slice(0, LIMITS.chapterChildren).map((atom, index) => parseAtom(atom, `${key}:chapter:${index}`)),
  };
}

export function parseChapterXml(xml: string): MkvChapterEdition[] {
  if (!xml.trim()) return [];
  const root = asRecord(asRecord(parser.parse(xml)).Chapters);
  return asList(root.EditionEntry).slice(0, LIMITS.chapterEditions).map((edition, index) => parseEdition(edition, `edition:${index}`));
}

// Writing

function element(tag: string, text: string): string {
  return `<${tag}>${escapeXml(text)}</${tag}>`;
}

function flagElement(tag: string, value: boolean): string {
  return element(tag, value ? '1' : '0');
}

function uidElement(tag: string, uid: string | undefined): string[] {
  return uid && /^\d{1,30}$/.test(uid) ? [element(tag, uid)] : [];
}

function block(tag: string, lines: string[]): string[] {
  return [`<${tag}>`, ...lines.map((line) => `  ${line}`), `</${tag}>`];
}

interface ChapterTime {
  text: string;
  nanoseconds: bigint;
}

/** Works on integers because chapters are precise to the nanosecond, which floating-point seconds are not. */
function parseChapterTime(value: string): ChapterTime {
  const match = value.trim().match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d)(?:\.(\d{1,9}))?$/);
  if (!match) throw new Error(`章节时间格式无效：${value || '空值'}`);
  const [hours, minutes, seconds] = [match[1] ?? '0', match[2], match[3]].map(BigInt);
  const fraction = (match[4] ?? '').padEnd(9, '0');
  const twoDigits = (part: bigint) => part.toString().padStart(2, '0');
  return {
    text: `${twoDigits(hours)}:${twoDigits(minutes)}:${twoDigits(seconds)}.${fraction}`,
    nanoseconds: (hours * 3600n + minutes * 60n + seconds) * 1_000_000_000n + BigInt(fraction),
  };
}

function displayXml(display: Omit<MkvChapterDisplay, 'key'>): string[] {
  const country = display.country?.trim() ?? '';
  return block('ChapterDisplay', [
    element('ChapterString', display.title.slice(0, LIMITS.chapterTitleLength) || UNTITLED),
    element('ChapterLanguage', languageTag(display.language, DEFAULT_LANGUAGE)),
    ...(display.languageIetf?.trim() ? [element('ChapLanguageIETF', languageTag(display.languageIetf, DEFAULT_LANGUAGE))] : []),
    ...(/^[A-Za-z]{2}$/.test(country) ? [element('ChapterCountry', country.toUpperCase())] : []),
  ]);
}

function atomXml(chapter: MkvChapterAtom): string[] {
  const start = parseChapterTime(chapter.start);
  const end = chapter.end?.trim() ? parseChapterTime(chapter.end) : undefined;
  if (end && end.nanoseconds < start.nanoseconds) {
    throw new Error(`章节“${chapter.displays[0]?.title || '未命名'}”的结束时间不能早于开始时间`);
  }
  const displays = chapter.displays.length ? chapter.displays : [{ title: UNTITLED, language: DEFAULT_LANGUAGE }];
  return block('ChapterAtom', [
    ...uidElement('ChapterUID', chapter.uid),
    element('ChapterTimeStart', start.text),
    ...(end ? [element('ChapterTimeEnd', end.text)] : []),
    flagElement('ChapterFlagHidden', chapter.hidden),
    flagElement('ChapterFlagEnabled', chapter.enabled),
    ...displays.slice(0, LIMITS.chapterDisplays).flatMap(displayXml),
    ...chapter.children.slice(0, LIMITS.chapterChildren).flatMap(atomXml),
  ]);
}

function editionXml(edition: MkvChapterEdition): string[] {
  return block('EditionEntry', [
    ...uidElement('EditionUID', edition.uid),
    flagElement('EditionFlagDefault', edition.defaultEdition),
    flagElement('EditionFlagHidden', edition.hidden),
    flagElement('EditionFlagOrdered', edition.ordered),
    ...edition.chapters.slice(0, LIMITS.chapterChildren).flatMap(atomXml),
  ]);
}

export function serializeChapterXml(editions: MkvChapterEdition[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">',
    ...block('Chapters', editions.slice(0, LIMITS.chapterEditions).flatMap(editionXml)),
    '',
  ].join('\n');
}
