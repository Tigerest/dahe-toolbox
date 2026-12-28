import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import type { MediaTask, MkvTrackOption } from '../../shared/types';
import { outputPaths, withExtractionOutput } from '../../src/domain/queue';
import { describeWithEngines } from './support/engines';
import { EPISODE_TRACKS, makeEpisode, SUBTITLE_TEXTS } from './support/media';
import { pictureHashes, probe, streamKinds } from './support/probe';
import { exportTask, failTask } from './support/queue';
import { createTask, withSourceInfo } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('track extraction', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('episode.mkv');
    await makeEpisode(source, 3);
  });

  async function extractionOf(isSelected: (track: MkvTrackOption) => boolean): Promise<MediaTask> {
    const task = await withSourceInfo(createTask('track-extract', 'extract-audio-all', [source]));
    return withExtractionOutput({ ...task, trackOptions: task.trackOptions?.map((track) => ({ ...track, selected: isSelected(track) })) });
  }

  it('writes each chosen track to its own file, named after language and title', async () => {
    const chosen: string[] = [EPISODE_TRACKS.mainAudio, EPISODE_TRACKS.forcedSubtitles];
    const task = await extractionOf((track) => chosen.includes(track.name));
    await exportTask(task);

    const [audio, subtitles] = outputPaths(task);
    expect([audio, subtitles].map((file) => path.basename(file))).toEqual([
      'episode_track-1_jpn_Original Japanese.aac',
      'episode_track-4_eng_Forced Signs.srt',
    ]);
    expect(streamKinds(await probe(audio))).toEqual(['audio aac']);
    expect(await readFile(subtitles, 'utf8')).toContain(SUBTITLE_TEXTS.forced);
  });

  it('extracts the picture without loss', async () => {
    const task = await extractionOf((track) => track.type === 'video');
    await exportTask(task);

    expect(streamKinds(await probe(task.outputPath))).toEqual(['video h264']);
    expect(await pictureHashes(task.outputPath)).toEqual(await pictureHashes(source));
  });

  it('gives every extracted file the modification time of the source', async () => {
    const task = await extractionOf((track) => track.type === 'audio');
    await exportTask(task);

    const { mtime } = await stat(source);
    expect(await Promise.all(outputPaths(task).map(async (file) => (await stat(file)).mtime))).toEqual([mtime, mtime]);
  });

  it('refuses to run without a selected track', async () => {
    expect(await failTask(await extractionOf(() => false))).toBe('请至少选择一条要提取的轨道');
  });
});
