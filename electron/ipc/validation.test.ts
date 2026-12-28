import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../shared/limits';
import type { ExecutionTask, FeatureId, MkvAttachmentOption, MkvChapterAtom, MkvChapterEdition } from '../../shared/types';
import { FEATURES } from '../../src/domain/features';
import { createTasks } from '../../src/domain/tasks';
import { isExecutionTask, isPathList } from './validation';

const INPUT = path.resolve('/media/clip.mkv');

function taskFor(featureId: FeatureId): ExecutionTask {
  const feature = FEATURES.find((candidate) => candidate.id === featureId)!;
  return createTasks({ feature, preset: feature.presets[0], inputPaths: [INPUT], idFactory: () => 'task-1' })[0];
}

const track = {
  key: '0:1', sourceIndex: 0, id: 1, type: 'audio', selected: true, language: 'jpn', name: '日语', defaultTrack: true, forcedTrack: false,
} as const;

const copiedAttachment: MkvAttachmentOption = {
  key: '0:1', sourceIndex: 0, id: 1, uid: '42', selected: true, isNew: false, fileName: 'font.ttf', contentType: 'font/ttf', size: 12,
  description: '字体', originalFileName: 'font.ttf', originalContentType: 'font/ttf', originalDescription: '',
};

const newAttachment: MkvAttachmentOption = { ...copiedAttachment, key: 'new:1', sourceIndex: -1, id: -1, isNew: true, externalPath: path.resolve('/fonts/new.ttf') };

const chapter: MkvChapterAtom = {
  key: 'chapter', uid: '7', start: '00:00:00.000', end: '00:01:00.000', hidden: false, enabled: true, children: [],
  displays: [{ key: 'display', title: '第一章', language: 'chi', languageIetf: 'zh-Hans', country: 'CN' }],
};

const edition: MkvChapterEdition = { key: 'edition', sourceIndex: 0, uid: '9', defaultEdition: true, hidden: false, ordered: false, chapters: [chapter] };

const transcode = taskFor('video-transcode');
const extraction: ExecutionTask = { ...taskFor('track-extract'), trackOptions: [{ ...track, outputPath: path.resolve('/media/clip.aac') }] };
const muxing: ExecutionTask = {
  ...taskFor('mkv-workshop'),
  trackOptions: [track],
  attachmentOptions: [copiedAttachment, newAttachment],
  chapterEditions: [edition],
};

const long = (length: number) => 'x'.repeat(length + 1);
const repeat = <Item>(item: Item, count: number): Item[] => Array.from({ length: count }, () => item);

function nested(depth: number): MkvChapterAtom {
  return depth === 0 ? chapter : { ...chapter, children: [nested(depth - 1)] };
}

describe('isExecutionTask', () => {
  it('accepts a complete task of every engine', () => {
    expect([transcode, muxing, extraction].map((task) => task.engine)).toEqual(['ffmpeg', 'mkvmerge', 'mkvextract']);
    expect([transcode, muxing, extraction].every(isExecutionTask)).toBe(true);
  });

  it('accepts the tasks created from every preset', () => {
    const tasks = FEATURES.flatMap((feature) => feature.presets.flatMap((preset) => createTasks({ feature, preset, inputPaths: [INPUT] })));
    expect(tasks.filter((task) => !isExecutionTask(task))).toEqual([]);
  });

  it('accepts values at their limits', () => {
    expect(isExecutionTask({ ...transcode, sources: repeat(INPUT, LIMITS.sourcesPerTask), previousOutputs: repeat(INPUT, LIMITS.previousOutputs) })).toBe(true);
    expect(isExecutionTask({ ...muxing, chapterEditions: [{ ...edition, chapters: [nested(LIMITS.chapterDepth)] }] })).toBe(true);
    expect(isExecutionTask({ ...muxing, chapterEditions: [{ ...edition, chapters: repeat(chapter, LIMITS.chapterAtoms) }] })).toBe(true);
  });

  it.each<[string, unknown]>([
    ['is not an object', 'task'],
    ['is null', null],
    ['has a numeric id', { ...transcode, id: 1 }],
    ['has an overlong id', { ...transcode, id: long(200) }],
    ['has an unknown feature', { ...transcode, featureId: 'format-disk' }],
    ['names an object method as its feature', { ...transcode, featureId: 'toString', engine: undefined }],
    ['has an unknown engine', { ...transcode, engine: 'powershell' }],
    ['pairs a feature with the engine of another', { ...transcode, engine: 'mkvmerge' }],
    ['has no sources', { ...transcode, sources: [] }],
    ['has too many sources', { ...transcode, sources: repeat(INPUT, LIMITS.sourcesPerTask + 1) }],
    ['has a relative source', { ...transcode, sources: ['clip.mkv'] }],
    ['has a relative output', { ...transcode, outputPath: 'clip.mp4' }],
    ['has no output directory', { ...transcode, outputDirectory: undefined }],
    ['has a relative previous output', { ...transcode, previousOutputs: ['old.mp4'] }],
    ['has too many previous outputs', { ...transcode, previousOutputs: repeat(INPUT, LIMITS.previousOutputs + 1) }],
    ['has no parameters', { ...transcode, parameters: undefined }],
  ])('rejects a task that %s', (_reason, task) => {
    expect(isExecutionTask(task)).toBe(false);
  });

  it.each(Object.keys(transcode.parameters))('rejects a missing or mistyped parameter %s', (field) => {
    expect(isExecutionTask({ ...transcode, parameters: { ...transcode.parameters, [field]: undefined } })).toBe(false);
    expect(isExecutionTask({ ...transcode, parameters: { ...transcode.parameters, [field]: ['-y'] } })).toBe(false);
  });

  it.each([
    ['hardwareDecode', 'cuda'],
    ['rateControl', 'ABR'],
    ['subtitleMode', 'embed'],
    ['quality', Number.NaN],
  ])('rejects parameter %s with the value %s', (field, value) => {
    expect(isExecutionTask({ ...transcode, parameters: { ...transcode.parameters, [field]: value } })).toBe(false);
  });

  it.each<[string, object]>([
    ['key', { key: 5 }],
    ['negative source index', { sourceIndex: -1 }],
    ['source index beyond the sources', { sourceIndex: 1 }],
    ['fractional id', { id: 1.5 }],
    ['negative id', { id: -1 }],
    ['huge id', { id: 100_001 }],
    ['type', { type: 'data' }],
    ['selected flag', { selected: 1 }],
    ['default flag', { defaultTrack: 'yes' }],
    ['forced flag', { forcedTrack: undefined }],
    ['language', { language: null }],
    ['overlong language', { language: long(40) }],
    ['IETF language', { languageIetf: 1 }],
    ['name', { name: undefined }],
    ['overlong name', { name: long(LIMITS.trackNameLength) }],
    ['relative output', { outputPath: 'clip.aac' }],
  ])('rejects a track with an invalid %s', (_reason, change) => {
    expect(isExecutionTask({ ...extraction, trackOptions: [{ ...track, ...change }] })).toBe(false);
  });

  it.each<[string, MkvAttachmentOption, object]>([
    ['key', copiedAttachment, { key: long(300) }],
    ['selected flag', copiedAttachment, { selected: 'true' }],
    ['new flag', copiedAttachment, { isNew: undefined }],
    ['file name', copiedAttachment, { fileName: long(LIMITS.attachmentNameLength) }],
    ['content type', copiedAttachment, { contentType: long(200) }],
    ['description', copiedAttachment, { description: long(LIMITS.attachmentDescriptionLength) }],
    ['negative size', copiedAttachment, { size: -1 }],
    ['infinite size', copiedAttachment, { size: Number.POSITIVE_INFINITY }],
    ['source index', copiedAttachment, { sourceIndex: 1 }],
    ['id', copiedAttachment, { id: -1 }],
    ['relative replacement', copiedAttachment, { replacementPath: 'font.ttf' }],
    ['original file name', copiedAttachment, { originalFileName: undefined }],
    ['original content type', copiedAttachment, { originalContentType: undefined }],
    ['original description', copiedAttachment, { originalDescription: undefined }],
    ['source of a new file', newAttachment, { sourceIndex: 0 }],
    ['missing path of a new file', newAttachment, { externalPath: undefined }],
    ['relative path of a new file', newAttachment, { externalPath: 'new.ttf' }],
  ])('rejects an attachment with an invalid %s', (_reason, attachment, change) => {
    expect(isExecutionTask({ ...muxing, attachmentOptions: [{ ...attachment, ...change }] })).toBe(false);
  });

  it.each<[string, object]>([
    ['key', { key: long(500) }],
    ['source index', { sourceIndex: 1 }],
    ['uid', { uid: 9 }],
    ['default flag', { defaultEdition: undefined }],
    ['hidden flag', { hidden: 0 }],
    ['ordered flag', { ordered: 'no' }],
    ['chapter list', { chapters: {} }],
  ])('rejects a chapter edition with an invalid %s', (_reason, change) => {
    expect(isExecutionTask({ ...muxing, chapterEditions: [{ ...edition, ...change }] })).toBe(false);
  });

  it.each<[string, object]>([
    ['key', { key: long(1000) }],
    ['uid', { uid: 7 }],
    ['start', { start: 0 }],
    ['overlong start', { start: long(40) }],
    ['end', { end: 60 }],
    ['hidden flag', { hidden: undefined }],
    ['enabled flag', { enabled: 1 }],
    ['empty title list', { displays: [] }],
    ['title list', { displays: repeat(chapter.displays[0], LIMITS.chapterDisplays + 1) }],
    ['title key', { displays: [{ ...chapter.displays[0], key: long(1200) }] }],
    ['title', { displays: [{ ...chapter.displays[0], title: long(LIMITS.chapterTitleLength) }] }],
    ['title language', { displays: [{ ...chapter.displays[0], language: long(40) }] }],
    ['IETF language', { displays: [{ ...chapter.displays[0], languageIetf: 1 }] }],
    ['country', { displays: [{ ...chapter.displays[0], country: long(8) }] }],
    ['child list', { children: undefined }],
    ['number of children', { children: repeat(chapter, LIMITS.chapterChildren + 1) }],
    ['child', { children: [{ ...chapter, start: 0 }] }],
  ])('rejects a chapter with an invalid %s', (_reason, change) => {
    expect(isExecutionTask({ ...muxing, chapterEditions: [{ ...edition, chapters: [{ ...chapter, ...change }] }] })).toBe(false);
  });

  it('rejects lists that are too long and chapters that are nested too deeply', () => {
    expect(isExecutionTask({ ...muxing, trackOptions: repeat(track, LIMITS.tracksPerTask + 1) })).toBe(false);
    expect(isExecutionTask({ ...muxing, attachmentOptions: repeat(copiedAttachment, LIMITS.attachmentsPerTask + 1) })).toBe(false);
    expect(isExecutionTask({ ...muxing, chapterEditions: repeat({ ...edition, chapters: [] }, LIMITS.chapterEditions + 1) })).toBe(false);
    expect(isExecutionTask({ ...muxing, chapterEditions: [{ ...edition, chapters: [nested(LIMITS.chapterDepth + 1)] }] })).toBe(false);
  });

  it('counts the chapters of all editions together', () => {
    const half = { ...edition, chapters: repeat(chapter, LIMITS.chapterAtoms / 2) };
    expect(isExecutionTask({ ...muxing, chapterEditions: [half, half] })).toBe(true);
    expect(isExecutionTask({ ...muxing, chapterEditions: [half, half, edition] })).toBe(false);
  });
});

describe('isPathList', () => {
  it('accepts absolute paths only, within its limits', () => {
    expect(isPathList([])).toBe(true);
    expect(isPathList([INPUT])).toBe(true);
    expect(isPathList(INPUT)).toBe(false);
    expect(isPathList(['clip.mkv'])).toBe(false);
    expect(isPathList([path.resolve('/', long(8192))])).toBe(false);
    expect(isPathList(repeat(INPUT, 2001))).toBe(false);
  });
});
