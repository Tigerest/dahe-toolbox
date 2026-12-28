import { beforeAll, expect, it } from 'vitest';
import { describeWithEngines } from './support/engines';
import { EPISODE_TRACKS, makeEpisode } from './support/media';
import { probe, streamKinds } from './support/probe';
import { exportTask } from './support/queue';
import { createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('audio export', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('episode.mkv');
    await makeEpisode(source, 2);
  });

  it('keeps every track with its language and title in an MKA file', async () => {
    const task = createTask('audio-tools', 'audio-mka', [source]);
    await exportTask(task);

    const { streams } = await probe(task.outputPath);
    expect(streams.map(({ codec_name, tags }) => [codec_name, tags?.language, tags?.title])).toEqual([
      ['aac', 'jpn', EPISODE_TRACKS.mainAudio],
      ['aac', 'eng', EPISODE_TRACKS.commentary],
    ]);
  });

  it.each([
    { presetId: 'audio-flac', stream: 'audio flac' },
    { presetId: 'audio-mp3', stream: 'audio mp3' },
  ])('$presetId writes only the first track, even when subtitles are set to be kept', async ({ presetId, stream }) => {
    const task = createTask('audio-tools', presetId, [source], { subtitleMode: 'copy' });
    await exportTask(task);

    const media = await probe(task.outputPath);
    expect(streamKinds(media)).toEqual([stream]);
    expect(media.streams[0].tags?.title ?? EPISODE_TRACKS.mainAudio).toBe(EPISODE_TRACKS.mainAudio);
  });

  it('changes sample rate and channels', async () => {
    const task = createTask('audio-tools', 'audio-flac', [source], { sampleRate: '44100', channelLayout: '2' });
    await exportTask(task);

    expect((await probe(task.outputPath)).streams[0]).toMatchObject({ sample_rate: '44100', channels: 2 });
  });
});
