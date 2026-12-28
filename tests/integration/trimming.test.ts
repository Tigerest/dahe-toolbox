import { copyFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { describeWithEngines, runEngine } from './support/engines';
import { makeClip } from './support/media';
import { expectDuration, pictureHashes, probe, streamKinds } from './support/probe';
import { exportTask, failTask, progressValues } from './support/queue';
import { AT_PLAYBACK_SPEED, createTask } from './support/tasks';
import { useWorkspace } from './support/workspace';

describeWithEngines('trimming', () => {
  const workspace = useWorkspace();
  let source = '';

  /** Twelve seconds at 30 fps with a keyframe every second. */
  beforeAll(async () => {
    source = workspace.file('source.mkv');
    await makeClip(source, 12);
  });

  it('copies the frames between two keyframes unchanged', async () => {
    const task = createTask('lossless-trim', 'trim-copy', [source], { trimStart: '00:00:01', trimEnd: '00:00:03' });
    await exportTask(task);

    const clip = await probe(task.outputPath);
    expect(streamKinds(clip)).toEqual(['video h264', 'audio aac']);
    expectDuration(clip, 2);
    expect((await pictureHashes(task.outputPath)).slice(0, 60)).toEqual((await pictureHashes(source)).slice(30, 90));
  });

  it('cuts at the exact time when it re-encodes', async () => {
    const task = createTask('lossless-trim', 'trim-accurate', [source], { trimStart: '00:01.500', trimEnd: '00:02.750' });
    await exportTask(task);

    const [video] = (await probe(task.outputPath)).streams;
    expect(Math.abs(Number(video.nb_read_packets) - 1.25 * 30)).toBeLessThanOrEqual(1);
  });

  it.each([
    { range: 'only a start', changes: { trimStart: '00:00:10' }, seconds: 2 },
    { range: 'only an end', changes: { trimEnd: '00:00:02' }, seconds: 2 },
  ])('accepts $range', async ({ changes, seconds }) => {
    const task = createTask('lossless-trim', 'trim-copy', [source], changes);
    await exportTask(task);

    expectDuration(await probe(task.outputPath), seconds);
  });

  it('refuses a start after the end of the source', async () => {
    const task = createTask('lossless-trim', 'trim-copy', [source], { trimStart: '00:01:00' });
    expect(await failTask(task)).toBe('剪辑起点超出媒体时长，请检查开始时间。');
  });

  it('trims raw audio beyond the length ffprobe estimates', async () => {
    const audio = workspace.file('estimated.aac');
    await runEngine('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=d=10', '-f', 'lavfi', '-i', 'anullsrc=d=30', '-filter_complex', '[0][1]concat=v=0:a=1', '-c:a', 'aac', audio]);
    expect((await probe(audio)).duration).toBeLessThan(25);
    const task = createTask('audio-tools', 'audio-flac', [audio], { trimStart: '00:00:30' });
    await exportTask(task);
    expectDuration(await probe(task.outputPath), 10);
    expect(await failTask(createTask('audio-tools', 'audio-flac', [audio], { trimStart: '00:01:00' }))).toContain('剪辑起点超出媒体时长');
  });

  it('refuses a start after the end of a merge', async () => {
    const second = workspace.file('second.mkv');
    await copyFile(source, second);
    const start = (trimStart: string) => createTask('video-merge', 'merge-copy', [source, second], { trimStart });
    await exportTask(start('00:00:20'));
    expect(await failTask(start('00:00:30'))).toContain('剪辑起点超出媒体时长');
  });

  it('raises progress evenly to 100 although the clip is much shorter than the source', async () => {
    const task = createTask('lossless-trim', 'trim-copy', [source], {
      ...AT_PLAYBACK_SPEED, trimStart: '00:00:02', trimEnd: '00:00:05',
    });
    const events = await exportTask(task);

    const progress = progressValues(events);
    expect(progress).toEqual([...progress].sort((first, second) => first - second));
    expect(progress.at(-1)).toBe(100);
    expect(progress.at(-2)).toBeGreaterThan(70);
    expect(progress.at(-2)).toBeLessThan(100);
    const remaining = events.flatMap((event) => (event.type === 'progress' && event.etaSeconds !== undefined ? [event.etaSeconds] : []));
    expect(Math.max(...remaining)).toBeLessThanOrEqual(3.5);
  });
});
