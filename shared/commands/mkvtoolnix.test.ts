import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import type { ExecutionTask, MkvAttachmentOption } from '../types';
import { attachmentMetadataChanged, attachmentMimeType, buildMkvextractArgs, buildMkvmergeArgs, languageTag } from './mkvtoolnix';

const task: ExecutionTask = {
  id: 'task-1',
  engine: 'mkvmerge',
  featureId: 'mkv-workshop',
  sources: ['C:\\Media Files\\input.mkv'],
  outputDirectory: 'D:\\Output',
  outputPath: 'D:\\Output\\input.mp4',
  parameters: DEFAULT_PARAMETERS,
};

/** The option together with the value that follows it. */
const optionIn = (args: string[], option: string) => args.slice(args.indexOf(option), args.indexOf(option) + 2);

describe('buildMkvmergeArgs', () => {
  const mergeTask: ExecutionTask = { ...task, engine: 'mkvmerge', featureId: 'mkv-workshop', outputPath: 'D:\\Output\\muxed.mkv' };

  it('builds per-source MKV track selection and metadata arguments', () => {
    const args = buildMkvmergeArgs({
      ...mergeTask,
      sources: ['C:\\video.mkv', 'C:\\subtitles.mkv'],
      trackOptions: [
        { key: '0:0', sourceIndex: 0, id: 0, type: 'video', selected: true, language: 'und', name: '', defaultTrack: true, forcedTrack: false },
        { key: '0:1', sourceIndex: 0, id: 1, type: 'audio', selected: false, language: 'jpn', name: 'Main', defaultTrack: true, forcedTrack: false },
        { key: '1:0', sourceIndex: 1, id: 0, type: 'subtitles', selected: true, language: 'zh-Hans', name: '简体', defaultTrack: false, forcedTrack: true },
      ],
    });
    expect(args).toContain('--no-audio');
    expect(optionIn(args, '--video-tracks')).toEqual(['--video-tracks', '0']);
    expect(args).toContain('0:zh-Hans');
    expect(args).toContain('0:简体');
    expect(args).toContain('0:1');
    expect(args.at(-1)).toBe('C:\\subtitles.mkv');
  });

  it.each([
    ['zh-Hant', 'chi', 'zh-Hant'],
    [undefined, 'jpn', 'jpn'],
    ['', 'jpn', 'jpn'],
    ['not a tag', 'eng', 'eng'],
    [undefined, 'not a tag', 'und'],
  ])('writes the language %s / %s as %s', (languageIetf, language, expected) => {
    const args = buildMkvmergeArgs({
      ...mergeTask,
      trackOptions: [{ key: '0:0', sourceIndex: 0, id: 0, type: 'subtitles', selected: true, language, languageIetf, name: '', defaultTrack: true, forcedTrack: false }],
    });
    expect(optionIn(args, '--language')).toEqual(['--language', `0:${expected}`]);
  });

  it('builds attachment selection, replacement, addition and chapter arguments', () => {
    const args = buildMkvmergeArgs({
      ...mergeTask,
      chapterEditions: [{ key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [] }],
      attachmentOptions: [
        { key: 'old-1', sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: 'renamed.ttf', contentType: 'font/ttf', size: 100, description: 'font', originalFileName: 'font.ttf', originalContentType: 'font/ttf', originalDescription: '' },
        { key: 'old-2', sourceIndex: 0, id: 2, selected: false, isNew: false, fileName: 'cover.jpg', contentType: 'image/jpeg', size: 200, description: '', originalFileName: 'cover.jpg', originalContentType: 'image/jpeg', originalDescription: '' },
        { key: 'new', sourceIndex: -1, id: -1, selected: true, isNew: true, externalPath: 'C:\\Fonts\\new.otf', fileName: 'new.otf', contentType: 'font/otf', size: 300, description: 'new font', originalFileName: 'new.otf', originalContentType: 'font/otf', originalDescription: '' },
      ],
    }, 'C:\\Temp\\chapters.xml');
    expect(optionIn(args, '--chapters')).toEqual(['--chapters', 'C:\\Temp\\chapters.xml']);
    expect(optionIn(args, '--attach-file')).toEqual(['--attach-file', 'C:\\Fonts\\new.otf']);
    expect(optionIn(args, '--attachments')).toEqual(['--attachments', '1']);
    expect(args).toContain('--no-chapters');
  });

  it('detects metadata edits and normalizes unsafe MIME values', () => {
    const attachment: MkvAttachmentOption = { key: 'a', sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: 'new.ttf', contentType: 'font/ttf', size: 12, description: '', originalFileName: 'old.ttf', originalContentType: 'font/ttf', originalDescription: '' };
    expect(attachmentMetadataChanged(attachment)).toBe(true);
    expect(attachmentMimeType('bad mime')).toBe('application/octet-stream');
  });
});

describe('buildMkvextractArgs', () => {
  const extractTask: ExecutionTask = { ...task, engine: 'mkvextract', featureId: 'track-extract' };

  it('builds selected MKV track extraction outputs', () => {
    const args = buildMkvextractArgs({
      ...extractTask,
      trackOptions: [
        { key: '0:1', sourceIndex: 0, id: 1, type: 'audio', selected: true, language: 'jpn', name: '', defaultTrack: true, forcedTrack: false, outputPath: 'D:\\Output\\track-1.aac' },
        { key: '0:2', sourceIndex: 0, id: 2, type: 'subtitles', selected: false, language: 'eng', name: '', defaultTrack: false, forcedTrack: false, outputPath: 'D:\\Output\\track-2.srt' },
      ],
    });
    expect(args).toEqual([task.sources[0], 'tracks', '1:D:\\Output\\track-1.aac']);
  });

  it('rejects an extraction without selected tracks', () => {
    expect(() => buildMkvextractArgs({ ...extractTask, trackOptions: [] })).toThrow(/至少选择/);
  });
});

describe('languageTag', () => {
  it('keeps valid tags and replaces everything mkvmerge would refuse', () => {
    expect(languageTag(' zh-Hans ', 'und')).toBe('zh-Hans');
    expect(languageTag('a'.repeat(35), 'und')).toBe('a'.repeat(35));
    for (const invalid of [undefined, '', '中文', '-zh', 'zh Hans', 'a'.repeat(36)]) expect(languageTag(invalid, 'und')).toBe('und');
  });
});
