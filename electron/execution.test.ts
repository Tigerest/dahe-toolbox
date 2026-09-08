import { describe, expect, it, vi } from 'vitest';
import { ExecutionQueue, buildFfmpegArgs, buildMkvextractArgs, buildMkvmergeArgs, parseArgumentString, type ExecutionTask, type TaskExecutionEvent } from './execution';

const task: ExecutionTask = {
  id: 'task-1',
  engine: 'ffmpeg',
  featureId: 'video-transcode',
  sources: ['C:\\Media Files\\input.mkv'],
  outputDirectory: 'D:\\Output',
  outputPath: 'D:\\Output\\input.mp4',
  parameters: {
    outputFormat: 'mp4', overwrite: false, preserveTimestamp: true, hardwareDecode: 'auto',
    trimStart: '', trimEnd: '', videoCodec: 'libx264', rateControl: 'CRF', quality: 23,
    videoBitrate: '', encoderPreset: 'medium', resolution: 'source', framerate: 'source',
    pixelFormat: 'yuv420p', audioCodec: 'aac', audioBitrate: '192k', sampleRate: 'source',
    channelLayout: 'source', subtitleMode: 'copy', deinterlace: false, audioNormalize: false,
    customInputArgs: '', customVideoArgs: '-tune "film grain"', customAudioArgs: '', customOutputArgs: '',
  },
};

describe('execution argument construction', () => {
  it('exports one audio stream to single-track formats and excludes subtitles from old audio presets', () => {
    const args = buildFfmpegArgs({ ...task, featureId: 'audio-tools', parameters: { ...task.parameters, outputFormat: 'flac', audioCodec: 'flac', videoCodec: 'disable' } });
    expect(args.slice(args.indexOf('-map'), args.indexOf('-map') + 2)).toEqual(['-map', '0:a:0']);
    expect(args).not.toContain('0:s?');
    expect(args).toContain('-sn');
    const multi = buildFfmpegArgs({ ...task, featureId: 'audio-tools', parameters: { ...task.parameters, outputFormat: 'mka', audioCodec: 'copy', videoCodec: 'disable' } });
    expect(multi).toContain('0:a');
  });

  it('keeps only the first video stream for GIF and image exports even with legacy subtitle settings', () => {
    const args = buildFfmpegArgs({ ...task, featureId: 'gif-image', parameters: { ...task.parameters, outputFormat: 'gif', videoCodec: 'gif' } });
    expect(args.slice(args.indexOf('-map'), args.indexOf('-map') + 2)).toEqual(['-map', '0:V:0']);
    expect(args).not.toContain('0:a?');
    expect(args).toContain('-an');
    expect(args).toContain('-sn');
  });
  it('parses quoted custom parameters without invoking a shell', () => {
    expect(parseArgumentString('-metadata title="My Video" -movflags +faststart')).toEqual([
      '-metadata', 'title=My Video', '-movflags', '+faststart',
    ]);
  });

  it('builds a structured H.264 command', () => {
    const args = buildFfmpegArgs(task);
    expect(args).toContain('C:\\Media Files\\input.mkv');
    expect(args).toContain('libx264');
    expect(args).toContain('mov_text');
    expect(args.at(-1)).toBe('D:\\Output\\input.mp4');
  });

  it('rejects malformed custom argument quotes', () => {
    expect(() => parseArgumentString('-metadata title="broken')).toThrow(/未闭合/);
  });

  it('turns absolute trim start/end points into the correct output duration', () => {
    const args = buildFfmpegArgs({
      ...task,
      parameters: { ...task.parameters, trimStart: '00:00:10.500', trimEnd: '00:00:25.750' },
    });
    expect(args.slice(args.indexOf('-t'), args.indexOf('-t') + 2)).toEqual(['-t', '15.25']);
    expect(args).not.toContain('-to');
  });

  it('rejects a trim end before its start', () => {
    expect(() => buildFfmpegArgs({
      ...task,
      parameters: { ...task.parameters, trimStart: '00:00:10', trimEnd: '00:00:09' },
    })).toThrow(/终点必须晚于/);
  });

  it('applies audio normalization to audio-only transcodes', () => {
    const args = buildFfmpegArgs({
      ...task,
      parameters: { ...task.parameters, videoCodec: 'disable', audioNormalize: true },
    });
    expect(args.slice(args.indexOf('-af'), args.indexOf('-af') + 2)).toEqual([
      '-af', 'loudnorm=I=-16:LRA=11:TP=-1.5',
    ]);
  });

  it('rejects filters that cannot be combined with stream copy', () => {
    expect(() => buildFfmpegArgs({
      ...task,
      parameters: { ...task.parameters, audioCodec: 'copy', audioNormalize: true },
    })).toThrow(/响度标准化需要重新编码音频/);
  });

  it('maps every input when creating a basic multi-track MKV', () => {
    const args = buildFfmpegArgs({
      ...task,
      featureId: 'mkv-workshop',
      sources: ['C:\\video.mkv', 'C:\\commentary.mka', 'C:\\subtitle.ass'],
      parameters: { ...task.parameters, outputFormat: 'mkv', videoCodec: 'copy', audioCodec: 'copy' },
    });
    expect(args).toContain('2:s?');
    expect(args.filter((value) => value === '-map')).toHaveLength(12);
    expect(args).toContain('-2:v:disp:attached_pic?');
  });

  it('builds per-source MKV track selection and metadata arguments', () => {
    const args = buildMkvmergeArgs({
      ...task,
      engine: 'mkvmerge',
      featureId: 'mkv-workshop',
      sources: ['C:\\video.mkv', 'C:\\subtitles.mkv'],
      outputPath: 'D:\\Output\\muxed.mkv',
      trackOptions: [
        { key: '0:0', sourceIndex: 0, id: 0, type: 'video', selected: true, language: 'und', name: '', defaultTrack: true, forcedTrack: false },
        { key: '0:1', sourceIndex: 0, id: 1, type: 'audio', selected: false, language: 'jpn', name: 'Main', defaultTrack: true, forcedTrack: false },
        { key: '1:0', sourceIndex: 1, id: 0, type: 'subtitles', selected: true, language: 'zh-Hans', name: '简体', defaultTrack: false, forcedTrack: true },
      ],
    });
    expect(args).toContain('--no-audio');
    expect(args.slice(args.indexOf('--video-tracks'), args.indexOf('--video-tracks') + 2)).toEqual(['--video-tracks', '0']);
    expect(args).toContain('0:zh-Hans');
    expect(args).toContain('0:简体');
    expect(args).toContain('0:1');
    expect(args.at(-1)).toBe('C:\\subtitles.mkv');
  });

  it('builds attachment selection, replacement, addition and chapter arguments', () => {
    const args = buildMkvmergeArgs({
      ...task,
      engine: 'mkvmerge',
      featureId: 'mkv-workshop',
      outputPath: 'D:\\Output\\edited.mkv',
      chapterEditions: [{ key: 'edition', sourceIndex: 0, defaultEdition: true, hidden: false, ordered: false, chapters: [] }],
      attachmentOptions: [
        { key: 'old-1', sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: 'renamed.ttf', contentType: 'font/ttf', size: 100, description: 'font', originalFileName: 'font.ttf', originalContentType: 'font/ttf', originalDescription: '' },
        { key: 'old-2', sourceIndex: 0, id: 2, selected: false, isNew: false, fileName: 'cover.jpg', contentType: 'image/jpeg', size: 200, description: '', originalFileName: 'cover.jpg', originalContentType: 'image/jpeg', originalDescription: '' },
        { key: 'new', sourceIndex: -1, id: -1, selected: true, isNew: true, externalPath: 'C:\\Fonts\\new.otf', fileName: 'new.otf', contentType: 'font/otf', size: 300, description: 'new font', originalFileName: 'new.otf', originalContentType: 'font/otf', originalDescription: '' },
      ],
    }, 'C:\\Temp\\chapters.xml');
    expect(args.slice(args.indexOf('--chapters'), args.indexOf('--chapters') + 2)).toEqual(['--chapters', 'C:\\Temp\\chapters.xml']);
    expect(args).toContain('--attach-file');
    expect(args).toContain('C:\\Fonts\\new.otf');
    expect(args.slice(args.indexOf('--attachments'), args.indexOf('--attachments') + 2)).toEqual(['--attachments', '1']);
    expect(args).toContain('--no-chapters');
  });

  it('builds selected MKV track extraction outputs', () => {
    const args = buildMkvextractArgs({
      ...task,
      engine: 'mkvextract',
      featureId: 'track-extract',
      trackOptions: [
        { key: '0:1', sourceIndex: 0, id: 1, type: 'audio', selected: true, language: 'jpn', name: '', defaultTrack: true, forcedTrack: false, outputPath: 'D:\\Output\\track-1.aac' },
        { key: '0:2', sourceIndex: 0, id: 2, type: 'subtitles', selected: false, language: 'eng', name: '', defaultTrack: false, forcedTrack: false, outputPath: 'D:\\Output\\track-2.srt' },
      ],
    });
    expect(args).toEqual([task.sources[0], 'tracks', '1:D:\\Output\\track-1.aac']);
  });

  it('rejects an extraction without selected tracks', () => {
    expect(() => buildMkvextractArgs({ ...task, engine: 'mkvextract', trackOptions: [] })).toThrow(/至少选择/);
  });

  it('cancels a queued task before its process is started', async () => {
    const queue = new ExecutionQueue();
    const events: TaskExecutionEvent[] = [];
    const nextTask = { ...structuredClone(task), id: 'task-2', outputPath: 'D:\\Output\\input-2.mp4' };

    expect(queue.start([task, nextTask], {}, (event) => events.push(event))).toEqual({ accepted: true });
    expect(queue.cancel(nextTask.id)).toBe(true);

    await vi.waitFor(() => {
      expect(events).toContainEqual({ taskId: nextTask.id, type: 'status', status: 'cancelled' });
    });
    expect(events.some((event) => event.taskId === nextTask.id && event.status === 'running')).toBe(false);
  });
});
