import type { ExecutionAttachmentOption, ExecutionChapterAtom, ExecutionChapterEdition } from './execution';

function xml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function timestampParts(value: string): { normalized: string; nanoseconds: bigint } {
  const match = value.trim().match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d)(?:\.(\d{1,9}))?$/);
  if (!match) throw new Error(`章节时间格式无效：${value || '空值'}`);
  const hours = BigInt(match[1] ?? 0);
  const minutes = BigInt(match[2]);
  const seconds = BigInt(match[3]);
  const fraction = (match[4] ?? '').padEnd(9, '0');
  const nanoseconds = (hours * 3600n + minutes * 60n + seconds) * 1_000_000_000n + BigInt(fraction || 0);
  return {
    normalized: `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${fraction || '000000000'}`,
    nanoseconds,
  };
}

function language(value: string | undefined, fallback = 'eng'): string {
  const normalized = (value ?? '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{0,34}$/.test(normalized) ? normalized : fallback;
}

function optionalUid(tag: string, value: string | undefined, indent: string): string[] {
  return value && /^\d{1,30}$/.test(value) ? [`${indent}<${tag}>${value}</${tag}>`] : [];
}

function atomXml(chapter: ExecutionChapterAtom, depth: number): string[] {
  const indent = '  '.repeat(depth);
  const childIndent = '  '.repeat(depth + 1);
  const start = timestampParts(chapter.start);
  const end = chapter.end?.trim() ? timestampParts(chapter.end) : undefined;
  if (end && end.nanoseconds <= start.nanoseconds) {
    throw new Error(`章节“${chapter.displays[0]?.title || '未命名'}”的结束时间必须晚于开始时间`);
  }
  const lines = [
    `${indent}<ChapterAtom>`,
    ...optionalUid('ChapterUID', chapter.uid, childIndent),
    `${childIndent}<ChapterTimeStart>${start.normalized}</ChapterTimeStart>`,
    ...(end ? [`${childIndent}<ChapterTimeEnd>${end.normalized}</ChapterTimeEnd>`] : []),
    `${childIndent}<ChapterFlagHidden>${chapter.hidden ? 1 : 0}</ChapterFlagHidden>`,
    `${childIndent}<ChapterFlagEnabled>${chapter.enabled ? 1 : 0}</ChapterFlagEnabled>`,
  ];
  const displays = chapter.displays.length ? chapter.displays : [{ key: 'fallback', title: '未命名章节', language: 'eng' }];
  for (const display of displays.slice(0, 100)) {
    lines.push(
      `${childIndent}<ChapterDisplay>`,
      `${childIndent}  <ChapterString>${xml(display.title.slice(0, 1000) || '未命名章节')}</ChapterString>`,
      `${childIndent}  <ChapterLanguage>${xml(language(display.language))}</ChapterLanguage>`,
    );
    if (display.languageIetf?.trim()) lines.push(`${childIndent}  <ChapLanguageIETF>${xml(language(display.languageIetf))}</ChapLanguageIETF>`);
    if (display.country?.trim() && /^[A-Za-z]{2}$/.test(display.country.trim())) {
      lines.push(`${childIndent}  <ChapterCountry>${xml(display.country.trim().toUpperCase())}</ChapterCountry>`);
    }
    lines.push(`${childIndent}</ChapterDisplay>`);
  }
  for (const child of chapter.children.slice(0, 1000)) lines.push(...atomXml(child, depth + 1));
  lines.push(`${indent}</ChapterAtom>`);
  return lines;
}

export function serializeChapterXml(editions: ExecutionChapterEdition[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">',
    '<Chapters>',
  ];
  for (const edition of editions.slice(0, 200)) {
    lines.push(
      '  <EditionEntry>',
      ...optionalUid('EditionUID', edition.uid, '    '),
      `    <EditionFlagDefault>${edition.defaultEdition ? 1 : 0}</EditionFlagDefault>`,
      `    <EditionFlagHidden>${edition.hidden ? 1 : 0}</EditionFlagHidden>`,
      `    <EditionFlagOrdered>${edition.ordered ? 1 : 0}</EditionFlagOrdered>`,
    );
    for (const chapter of edition.chapters.slice(0, 1000)) lines.push(...atomXml(chapter, 2));
    lines.push('  </EditionEntry>');
  }
  lines.push('</Chapters>', '');
  return lines.join('\n');
}

export function attachmentMetadataChanged(attachment: ExecutionAttachmentOption): boolean {
  return !attachment.isNew && !attachment.replacementPath && (
    attachment.fileName !== attachment.originalFileName
    || attachment.contentType !== attachment.originalContentType
    || (attachment.description ?? '') !== attachment.originalDescription
  );
}

export function safeAttachmentMime(value: string): string {
  const trimmed = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$/.test(trimmed)
    ? trimmed.slice(0, 200)
    : 'application/octet-stream';
}
