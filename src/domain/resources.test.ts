import { describe, expect, it } from 'vitest';
import { appendTrackSources, createAttachmentOptions, createChapterEditions, createTrackOptions, extractionExtension, extractionOutputPath } from './resources';
import { buildMkvmergeArgs } from '../../shared/commands/mkvtoolnix';
import { FEATURES } from './features';
import { createTasks } from './tasks';
import { LIMITS } from '../../shared/limits';
import type { MediaSourceInfo, MkvChapterAtom } from '../../shared/types';

const sourceInfo: MediaSourceInfo = {
  sourcePath: 'C:\\Media\\Episode 01.mkv',
  containerType: 'Matroska',
  tracks: [
    { id: 0, type: 'video', codec: 'AVC/H.264', codecId: 'V_MPEG4/ISO/AVC', language: 'und', name: '', defaultTrack: true, forcedTrack: false, enabledTrack: true },
    { id: 1, type: 'audio', codec: 'AAC', codecId: 'A_AAC', language: 'jpn', languageIetf: 'ja', name: 'Main / 日本語', defaultTrack: true, forcedTrack: false, enabledTrack: true },
    { id: 2, type: 'subtitles', codec: 'SubRip/SRT', codecId: 'S_TEXT/UTF8', language: 'chi', name: '简体', defaultTrack: false, forcedTrack: true, enabledTrack: true },
  ],
  attachments: [],
  chapterEntries: 0,
  chapterEditions: [],
};

describe('MKV track configuration', () => {
  it('maps common codec IDs to extraction extensions', () => {
    expect(extractionExtension('A_FLAC', 'FLAC', 'audio')).toBe('flac');
    expect(extractionExtension('S_HDMV/PGS', 'HDMV PGS', 'subtitles')).toBe('sup');
    expect(extractionExtension('V_MPEGH/ISO/HEVC', 'HEVC/H.265', 'video')).toBe('h265');
  });

  it('builds filesystem-safe track output names', () => {
    expect(extractionOutputPath(sourceInfo.sourcePath, 'D:\\Tracks', sourceInfo.tracks[1])).toBe(
      'D:\\Tracks\\Episode 01_track-1_ja_Main _ 日本語.aac',
    );
  });

  it('selects only audio tracks for the audio extraction preset', () => {
    const feature = FEATURES.find((item) => item.id === 'track-extract')!;
    const task = createTasks({ feature, preset: feature.presets[0], inputPaths: [sourceInfo.sourcePath], idFactory: () => 'extract' })[0];
    const options = createTrackOptions(task, [sourceInfo]);
    expect(options.filter((track) => track.selected).map((track) => track.id)).toEqual([1]);
    expect(options[1].outputPath).toMatch(/track-1_ja/);
  });

  it('selects all tracks for MKV remux while preserving flags', () => {
    const feature = FEATURES.find((item) => item.id === 'mkv-workshop')!;
    const task = createTasks({ feature, preset: feature.presets[0], inputPaths: [sourceInfo.sourcePath], idFactory: () => 'mux' })[0];
    const options = createTrackOptions(task, [sourceInfo]);
    expect(options.every((track) => track.selected)).toBe(true);
    expect(options[2].forcedTrack).toBe(true);
  });

  it('appends external tracks without resetting existing edits, attachments or chapters', () => {
    const feature = FEATURES.find((item) => item.id === 'mkv-workshop')!;
    const original = createTasks({ feature, preset: feature.presets[0], inputPaths: [sourceInfo.sourcePath] })[0];
    original.sourceInfo = [sourceInfo];
    original.inspectionStatus = 'ready';
    original.trackOptions = createTrackOptions(original, [sourceInfo]);
    original.trackOptions[1] = { ...original.trackOptions[1], selected: false, name: '保留我的编辑', language: 'eng' };
    original.attachmentOptions = createAttachmentOptions([sourceInfo]);
    original.chapterEditions = createChapterEditions([sourceInfo]);
    const external: MediaSourceInfo = { ...sourceInfo, sourcePath: 'D:\\外置字幕.srt', tracks: [{ ...sourceInfo.tracks[2], id: 0 }], attachments: [{ id: 0, fileName: 'font.ttf', contentType: 'font/ttf', size: 123 }] };
    const result = appendTrackSources(original, [external]);
    expect(result.sources).toEqual([sourceInfo.sourcePath, external.sourcePath]);
    expect(result.trackOptions?.[1]).toEqual(original.trackOptions[1]);
    expect(result.trackOptions?.[3]).toMatchObject({ key: '1:0', sourceIndex: 1, id: 0, selected: true });
    expect(result.chapterEditions).toEqual(original.chapterEditions);
    expect(result.attachmentOptions?.[0]).toMatchObject({ key: '1:0', sourceIndex: 1, selected: false });
    const args = buildMkvmergeArgs(result);
    expect(args).toContain(external.sourcePath);
    expect(args).toContain('--no-attachments');
    expect(args).toContain('--no-audio');
    expect(original.sources).toHaveLength(1);
  });

  it('deduplicates appended sources and refuses additions to extraction tasks', () => {
    const feature = FEATURES.find((item) => item.id === 'mkv-workshop')!;
    const original = createTasks({ feature, preset: feature.presets[0], inputPaths: [sourceInfo.sourcePath] })[0];
    original.sourceInfo = [sourceInfo]; original.trackOptions = createTrackOptions(original, [sourceInfo]); original.inspectionStatus = 'ready';
    expect(appendTrackSources(original, [{ ...sourceInfo, sourcePath: sourceInfo.sourcePath.toLowerCase() }]).sources).toHaveLength(1);
    const added = { ...sourceInfo, sourcePath: 'D:\\other.mkv' };
    expect(appendTrackSources(original, [added, added]).sources).toHaveLength(2);
    expect(() => appendTrackSources({ ...original, engine: 'mkvextract' }, [added])).toThrow('MKV 封装');
  });

  it('gives deeply nested chapters unique keys short enough for the main process', () => {
    const nested = (depth: number): MkvChapterAtom => ({
      key: 'edition:0:chapter:0', start: '00:00:00', hidden: false, enabled: true,
      displays: [{ key: 'display', title: `层级 ${depth}`, language: 'chi' }],
      children: depth < LIMITS.chapterDepth ? [nested(depth + 1), nested(LIMITS.chapterDepth)] : [],
    });
    const edition = { key: 'edition:0', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [nested(1)] };
    const keysOf = (chapter: MkvChapterAtom): string[] => [chapter.key, ...chapter.displays.map((display) => display.key), ...chapter.children.flatMap(keysOf)];
    const keys = createChapterEditions([{ ...sourceInfo, chapterEditions: [edition] }])[0].chapters.flatMap(keysOf);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Math.max(...keys.map((key) => key.length))).toBeLessThan(500);
  });
});
