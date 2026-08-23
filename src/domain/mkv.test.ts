import { describe, expect, it } from 'vitest';
import { createTrackOptions, extractionExtension, extractionOutputPath } from './mkv';
import { FEATURES } from './features';
import { createTasks } from './taskFactory';
import type { MediaSourceInfo } from './types';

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
});
