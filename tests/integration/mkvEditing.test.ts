import { writeFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { inspectMedia } from '../../electron/mkv/identification';
import type { MediaTask, MkvTrackOption } from '../../shared/types';
import { appendTrackSources } from '../../src/domain/resources';
import { describeWithEngines, ENGINES, runEngine } from './support/engines';
import { addResources, EPISODE_TRACKS, makeClip, makeEpisode } from './support/media';
import { identify, probe } from './support/probe';
import { exportTask } from './support/queue';
import { createMuxTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

function editTracks(task: MediaTask, edit: (track: MkvTrackOption) => Partial<MkvTrackOption>): MediaTask {
  return { ...task, trackOptions: task.trackOptions?.map((track) => ({ ...track, ...edit(track) })) };
}

describeWithEngines('MKV workshop', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    const bare = workspace.file('bare.mkv');
    source = workspace.file('episode.mkv');
    await makeEpisode(bare, 3);
    await addResources(bare, source, {
      chapters: [{ start: '00:00:00.000', title: '原始开场' }],
      attachments: [{ name: 'font.ttf', description: 'original font', mimeType: 'font/ttf', content: 'FONT' }],
    });
  });

  it('reads tracks, attachments and chapters of a source', async () => {
    const info = await inspectMedia(ENGINES, source);

    expect(info).toMatchObject({ sourcePath: source, containerType: 'Matroska', chapterEntries: 1 });
    expect(info.tracks.map((track) => [track.id, track.type, track.language, track.name, track.defaultTrack, track.forcedTrack])).toEqual([
      [0, 'video', 'und', '', false, false],
      [1, 'audio', 'jpn', EPISODE_TRACKS.mainAudio, true, false],
      [2, 'audio', 'eng', EPISODE_TRACKS.commentary, false, false],
      [3, 'subtitles', 'chi', EPISODE_TRACKS.subtitles, true, false],
      [4, 'subtitles', 'eng', EPISODE_TRACKS.forcedSubtitles, false, true],
    ]);
    expect(info.tracks[0].pixelDimensions).toBe('320x180');
    expect(info.tracks[1]).toMatchObject({ codecId: 'A_AAC', audioChannels: 1, audioSamplingFrequency: 48_000 });
    expect(info.attachments).toMatchObject([{ fileName: 'font.ttf', contentType: 'font/ttf', description: 'original font', size: 4 }]);
    expect(info.chapterEditions[0].chapters[0].displays[0]).toMatchObject({ title: '原始开场', language: 'chi' });
  });

  it('rejects a file that is not media with a readable message', async () => {
    const notes = workspace.file('notes.mkv');
    await writeFile(notes, 'just some text');

    await expect(inspectMedia(ENGINES, notes)).rejects.toThrow(/[\u4e00-\u9fff]/);
  });

  it('writes the selected tracks with edited language, name and flags', async () => {
    const task = editTracks(await createMuxTask([source]), (track) => {
      if (track.name === EPISODE_TRACKS.mainAudio) return { language: 'ja', name: 'Primary Audio', defaultTrack: false };
      if (track.name === EPISODE_TRACKS.commentary) return { selected: false };
      if (track.name === EPISODE_TRACKS.subtitles) return { selected: false };
      return track.type === 'subtitles' ? { name: '强制字幕 & "招牌"', defaultTrack: true } : {};
    });
    await exportTask(task);

    const { tracks } = await identify(task.outputPath);
    const written = tracks.map(({ type, properties: p }) => [type, p.language_ietf, p.track_name, p.default_track, p.forced_track]);
    expect(written).toEqual([
      ['video', 'und', undefined, false, false],
      ['audio', 'ja', 'Primary Audio', false, false],
      ['subtitles', 'en', '强制字幕 & "招牌"', true, true],
    ]);
  });

  it('tells simplified from traditional Chinese', async () => {
    const tagged = workspace.file('tagged.mkv');
    const tags = ['1:zh-Hans', '2:zh-Hant', '3:zh-Hans-CN', '4:yue'];
    await runEngine('mkvmerge', ['--output', tagged, ...tags.flatMap((tag) => ['--language', tag]), source]);
    const task = editTracks(await createMuxTask([tagged]), (track) => (track.id === 4 ? { language: 'zh-Hant-HK', languageIetf: 'zh-Hant-HK' } : {}));
    await exportTask(task);

    const { tracks } = await identify(task.outputPath);
    expect(tracks.map((track) => track.properties.language_ietf)).toEqual(['und', 'zh-Hans', 'zh-Hant', 'zh-Hans-CN', 'zh-Hant-HK']);
  });

  it('keeps names of 1000 characters', async () => {
    const named = workspace.file('named.mkv');
    const name = '长'.repeat(1000);
    await runEngine('mkvmerge', ['--output', named, '--track-name', `0:${name}`, source]);
    const task = await createMuxTask([named]);
    await exportTask(task);

    expect((await identify(task.outputPath)).tracks[0].properties.track_name).toBe(name);
  });

  it('adds the tracks of another file without its attachments and chapters', async () => {
    const extra = workspace.file('extra.mkv');
    await makeClip(extra, 3);
    const task = appendTrackSources(await createMuxTask([source]), [await inspectMedia(ENGINES, extra)]);
    const withoutExtraVideo = editTracks(task, (track) => (track.sourceIndex === 1 && track.type === 'video' ? { selected: false } : {}));
    await exportTask(withoutExtraVideo);

    const result = await identify(task.outputPath);
    expect(result.tracks.map((track) => track.type).sort()).toEqual(['audio', 'audio', 'audio', 'subtitles', 'subtitles', 'video']);
    expect(result.attachments).toHaveLength(1);
    expect((await probe(task.outputPath)).chapters).toHaveLength(1);
  });

  it('combines track, attachment and chapter edits in one export', async () => {
    const task = editTracks(await createMuxTask([source]), (track) => ({ selected: track.type === 'video', name: '正片' }));
    task.attachmentOptions![0].fileName = 'renamed.ttf';
    task.chapterEditions![0].chapters[0].displays[0].title = '新的开场';
    await exportTask(task);

    const result = await identify(task.outputPath);
    expect(result.tracks.map((track) => [track.type, track.properties.track_name])).toEqual([['video', '正片']]);
    expect(result.attachments.map((attachment) => attachment.file_name)).toEqual(['renamed.ttf']);
    expect((await probe(task.outputPath)).chapters.map((chapter) => chapter.tags?.title)).toEqual(['新的开场']);
  });
});
