import { readFile, stat, utimes } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { runProcess } from '../../electron/process/runProcess';
import { HARDWARE_ENCODERS } from '../../shared/encoders';
import { describeWithEngines, ENGINES, runEngine } from './support/engines';
import { addResources, makeEpisode } from './support/media';
import { expectDuration, probe, streamKinds } from './support/probe';
import { exportTask, progressValues } from './support/queue';
import { createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

/** Why FFmpeg cannot use a hardware encoder on this computer, or undefined when it can. */
async function encoderProblem(encoder: string): Promise<string | undefined> {
  const result = await runProcess(ENGINES.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.1',
    '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-',
  ], { timeoutMs: 10_000 });
  return result.code === 0 ? undefined : result.error ?? result.stderr.trim().split('\n')[0];
}

describeWithEngines('transcoding', () => {
  const workspace = useWorkspace();
  let source = '';

  beforeAll(async () => {
    source = workspace.file('episode.mkv');
    await makeEpisode(source, 3);
  });

  it('reports progress, then completes with a playable file', async () => {
    const task = createTask('video-transcode', 'h264-balanced', [source]);
    const events = await exportTask(task);

    expect(progressValues(events).at(-1)).toBe(100);
    expect(streamKinds(await probe(task.outputPath))).toContain('video h264');
  });

  it('applies picture and sound settings', async () => {
    const task = createTask('video-transcode', 'h264-balanced', [source], {
      resolution: '160:-2', framerate: '15', deinterlace: true,
      sampleRate: '44100', channelLayout: '2', audioNormalize: true,
      subtitleMode: 'disable',
    });
    await exportTask(task);

    const [video, ...others] = (await probe(task.outputPath)).streams;
    expect(video).toMatchObject({ width: 160, height: 90, avg_frame_rate: '15/1' });
    expect(others.map((stream) => stream.codec_type)).toEqual(['audio', 'audio']);
    expect(others[0]).toMatchObject({ sample_rate: '44100', channels: 2 });
  });

  it('passes quoted custom arguments on as single values', async () => {
    const task = createTask('video-transcode', 'stream-copy', [source], { customOutputArgs: '-metadata title="第 1 话 & \\"预告\\""' });
    await exportTask(task);

    const report = await runEngine('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=title', '-of', 'csv=p=0:e=none', task.outputPath]);
    expect(report.trim()).toBe('第 1 话 & "预告"');
  });

  it('leaves embedded cover art out of the converted video', async () => {
    const cover = workspace.file('cover.jpg');
    const illustrated = workspace.file('with-cover.mkv');
    await runEngine('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', '-update', '1', cover]);
    await addResources(source, illustrated, {
      attachments: [{ name: 'cover.jpg', description: 'cover', mimeType: 'image/jpeg', content: await readFile(cover) }],
    });
    expect(streamKinds(await probe(illustrated))).toContain('video mjpeg');

    const task = createTask('video-transcode', 'h264-balanced', [illustrated]);
    await exportTask(task);

    expect(streamKinds(await probe(task.outputPath)).filter((kind) => kind.startsWith('video'))).toEqual(['video h264']);
  });

  it('gives the output the modification time of the source unless that is switched off', async () => {
    const recorded = new Date('2020-02-02T10:20:30Z');
    await utimes(source, recorded, recorded);
    const dated = createTask('video-transcode', 'stream-copy', [source]);
    const undated = createTask('video-transcode', 'stream-copy', [source], { preserveTimestamp: false });
    await exportTask(dated);
    await exportTask(undated);

    expect((await stat(dated.outputPath)).mtime).toEqual(recorded);
    expect((await stat(undated.outputPath)).mtimeMs).toBeGreaterThan(Date.now() - 60_000);
  });

  describe('hardware encoders', () => {
    it.for(HARDWARE_ENCODERS.map(({ id, fallback }) => ({ id, codec: fallback === 'libx265' ? 'hevc' : 'h264' })))(
      '$id writes $codec video',
      async ({ id, codec }, { skip }) => {
        const problem = await encoderProblem(id);
        if (problem) console.warn(`Skipped ${id}: not usable on this computer (${problem})`);
        skip(Boolean(problem), problem);

        const task = createTask('video-transcode', 'h264-balanced', [source], { videoCodec: id });
        await exportTask(task);

        const media = await probe(task.outputPath);
        expect(streamKinds(media)[0]).toBe(`video ${codec}`);
        expectDuration(media, 3);
      },
    );
  });
});
