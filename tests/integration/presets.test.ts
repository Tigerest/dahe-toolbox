import { beforeAll, expect, it } from 'vitest';
import { FEATURES } from '../../src/domain/features';
import { outputPaths } from '../../src/domain/queue';
import { taskIssue } from '../../src/domain/taskIssue';
import { isMkvTask } from '../../src/domain/tasks';
import { describeWithEngines } from './support/engines';
import { makeEpisode } from './support/media';
import { expectDuration, probe, type ProbedStream, streamKinds } from './support/probe';
import { exportTask } from './support/queue';
import { createTask, withSourceInfo } from './support/tasks';
import { useWorkspace } from './support/workspace';

interface ExpectedFile {
  container: string;
  streams: string[];
  duration?: number;
  picture?: Partial<ProbedStream>;
}

const SOURCE_SECONDS = 2;
const MP4 = 'mov,mp4,m4a,3gp,3g2,mj2';
const MKV = 'matroska,webm';
const copiedTracks = ['video h264', 'audio aac', 'audio aac', 'subtitle subrip', 'subtitle subrip'];
const mp4Tracks = (video: string): string[] => [`video ${video}`, 'audio aac', 'audio aac', 'subtitle mov_text', 'subtitle mov_text'];

/** The files each preset promises, made from an MKV with one H.264, two AAC and two SubRip tracks. */
const EXPECTED_FILES: Record<string, ExpectedFile[]> = {
  'h264-balanced': [{ container: MP4, streams: mp4Tracks('h264'), picture: { pix_fmt: 'yuv420p', width: 320, height: 180 } }],
  'h265-quality': [{ container: MP4, streams: mp4Tracks('hevc'), picture: { pix_fmt: 'yuv420p10le', width: 320, height: 180 } }],
  'stream-copy': [{ container: MKV, streams: copiedTracks }],
  'trim-copy': [{ container: MKV, streams: copiedTracks }],
  'trim-accurate': [{ container: MP4, streams: mp4Tracks('h264') }],
  'merge-copy': [{ container: MKV, streams: copiedTracks, duration: SOURCE_SECONDS * 2 }],
  'audio-flac': [{ container: 'flac', streams: ['audio flac'] }],
  'audio-mp3': [{ container: 'mp3', streams: ['audio mp3'] }],
  'audio-mka': [{ container: MKV, streams: ['audio aac', 'audio aac'] }],
  'subtitle-copy': [{ container: MKV, streams: copiedTracks }],
  'mkv-mux': [{ container: MKV, streams: copiedTracks }],
  'extract-audio-all': [{ container: 'aac', streams: ['audio aac'] }, { container: 'aac', streams: ['audio aac'] }],
  'extract-subtitle-all': [
    { container: 'srt', streams: ['subtitle subrip'], duration: 0 },
    { container: 'srt', streams: ['subtitle subrip'], duration: 0 },
  ],
  'gif-balanced': [{ container: 'gif', streams: ['video gif'], picture: { width: 720 } }],
  'thumbnail-jpg': [{ container: 'image2', streams: ['video mjpeg'], duration: 0, picture: { width: 320, height: 180, nb_read_packets: '1' } }],
};

describeWithEngines('presets', () => {
  const workspace = useWorkspace();

  beforeAll(() => Promise.all(['one.mkv', 'two.mkv'].map((name) => makeEpisode(workspace.file(name), SOURCE_SECONDS))));

  it.each(FEATURES.flatMap((feature) => feature.presets.map((preset) => ({ featureId: feature.id, presetId: preset.id }))))(
    '$featureId / $presetId delivers what it promises',
    async ({ featureId, presetId }) => {
      const inputs = (featureId === 'video-merge' ? ['one.mkv', 'two.mkv'] : ['one.mkv']).map(workspace.file);
      const created = createTask(featureId, presetId, inputs);
      const task = isMkvTask(created) ? await withSourceInfo(created) : created;
      expect(taskIssue(task, [task])).toBeUndefined();

      await exportTask(task);

      const files = outputPaths(task);
      const expected = EXPECTED_FILES[presetId];
      expect(expected, `expected files of the preset ${presetId}`).toHaveLength(files.length);
      for (const [index, file] of files.entries()) {
        const media = await probe(file);
        const { container, streams, duration = SOURCE_SECONDS, picture } = expected[index];
        expect(media.container).toBe(container);
        expect(streamKinds(media)).toEqual(streams);
        if (duration) expectDuration(media, duration);
        if (picture) expect(media.streams[0]).toMatchObject(picture);
      }
    },
  );
});
