import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ExecutionQueue } = require('../dist-electron/execution.js');
const { inspectWithMkvmerge } = require('../dist-electron/mkvInspection.js');
const ffmpeg = process.argv[2] || process.env.DAHE_TEST_FFMPEG || path.resolve('resources/engines/ffmpeg/ffmpeg.exe');
const ffprobe = process.argv[3] || process.env.DAHE_TEST_FFPROBE || path.resolve('resources/engines/ffmpeg/ffprobe.exe');
const mkvmerge = process.argv[4] || process.env.MEDIA_FORGE_TEST_MKVMERGE || path.resolve('resources/engines/mkvtoolnix/mkvmerge.exe');
const mkvextract = process.argv[5] || process.env.MEDIA_FORGE_TEST_MKVEXTRACT || path.resolve('resources/engines/mkvtoolnix/mkvextract.exe');
const mkvpropedit = process.argv[6] || process.env.MEDIA_FORGE_TEST_MKVPROPEDIT || path.resolve('resources/engines/mkvtoolnix/mkvpropedit.exe');
const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'dahe-toolbox-smoke-'));

function run(command, args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} 运行超时`));
    }, timeoutMs);
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk.toString('utf8')}`.slice(-16_384); });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr || `${command} 退出码 ${code}`));
    });
  });
}

function parameters(overrides = {}) {
  return {
    outputFormat: 'mp4', overwrite: true, preserveTimestamp: true, hardwareDecode: 'off',
    trimStart: '', trimEnd: '', videoCodec: 'libx264', rateControl: 'CRF', quality: 28,
    videoBitrate: '', encoderPreset: 'ultrafast', resolution: 'source', framerate: 'source',
    pixelFormat: 'yuv420p', audioCodec: 'aac', audioBitrate: '96k', sampleRate: 'source',
    channelLayout: 'source', subtitleMode: 'disable', deinterlace: false, audioNormalize: false,
    customInputArgs: '', customVideoArgs: '', customAudioArgs: '', customOutputArgs: '',
    ...overrides,
  };
}

function execute(task, onEvent) {
  return new Promise((resolve, reject) => {
    const queue = new ExecutionQueue();
    const events = [];
    const timeout = setTimeout(() => reject(new Error(`任务 ${task.id} 未在时限内结束`)), 25_000);
    const result = queue.start([task], { ffmpeg, ffprobe, mkvmerge, mkvextract, mkvpropedit }, (event) => {
      events.push(event);
      onEvent?.(event, queue);
      if (event.type === 'complete' || event.type === 'failed' || event.status === 'cancelled') {
        clearTimeout(timeout);
        resolve(events);
      }
    });
    if (!result.accepted) {
      clearTimeout(timeout);
      reject(new Error(result.error));
    }
  });
}

const source = path.join(temporaryRoot, 'synthetic-source.mkv');
const baseSource = path.join(temporaryRoot, 'synthetic-base.mkv');
const encoded = path.join(temporaryRoot, 'encoded-output.mp4');
const cancelledOutput = path.join(temporaryRoot, 'cancelled-output.mp4');
const failedOutput = path.join(temporaryRoot, 'failed-output.mp4');
const audioOutput = path.join(temporaryRoot, 'all-audio.mka');
const muxOutput = path.join(temporaryRoot, 'multi-track.mkv');
const extractedAudio = path.join(temporaryRoot, 'selected-audio.aac');
const extractedSubtitle = path.join(temporaryRoot, 'selected-subtitle.srt');
const gifOutput = path.join(temporaryRoot, 'preview.gif');
const trimOutput = path.join(temporaryRoot, 'trimmed.mkv');
const subtitleOne = path.join(temporaryRoot, 'zh-Hans.srt');
const subtitleTwo = path.join(temporaryRoot, 'forced-en.srt');
const chapterXml = path.join(temporaryRoot, 'chapters.xml');
const originalFont = path.join(temporaryRoot, 'original-font.ttf');
const originalCover = path.join(temporaryRoot, 'original-cover.jpg');
const originalBlob = path.join(temporaryRoot, 'original-blob.bin');
const replacementBlob = path.join(temporaryRoot, 'replacement-blob.bin');
const addedNote = path.join(temporaryRoot, 'added-note.txt');

try {
  await writeFile(subtitleOne, '1\n00:00:00,100 --> 00:00:03,000\n简体字幕测试\n', 'utf8');
  await writeFile(subtitleTwo, '1\n00:00:00,100 --> 00:00:03,000\nForced subtitle test\n', 'utf8');
  await writeFile(originalFont, 'ORIGINAL FONT PAYLOAD', 'utf8');
  await writeFile(originalCover, 'COVER TO DELETE', 'utf8');
  await writeFile(originalBlob, 'OLD ATTACHMENT CONTENT', 'utf8');
  await writeFile(replacementBlob, 'REPLACED ATTACHMENT CONTENT', 'utf8');
  await writeFile(addedNote, 'NEW ATTACHMENT CONTENT', 'utf8');
  await writeFile(chapterXml, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">\n<Chapters><EditionEntry><EditionFlagDefault>1</EditionFlagDefault><ChapterAtom><ChapterTimeStart>00:00:00.000</ChapterTimeStart><ChapterTimeEnd>00:00:04.000</ChapterTimeEnd><ChapterDisplay><ChapterString>原始开场</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom><ChapterAtom><ChapterTimeStart>00:00:04.000</ChapterTimeStart><ChapterDisplay><ChapterString>正片</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></EditionEntry></Chapters>`, 'utf8');
  await run(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
    '-f', 'srt', '-i', subtitleOne,
    '-f', 'srt', '-i', subtitleTwo,
    '-t', '12', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s', '-map', '4:s',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-c:s', 'srt',
    '-metadata:s:a:0', 'language=jpn', '-metadata:s:a:0', 'title=Original Japanese',
    '-metadata:s:a:1', 'language=eng', '-metadata:s:a:1', 'title=Commentary',
    '-metadata:s:s:0', 'language=chi', '-metadata:s:s:0', 'title=简体字幕',
    '-metadata:s:s:1', 'language=eng', '-metadata:s:s:1', 'title=Forced Signs',
    '-disposition:a:0', 'default', '-disposition:a:1', '0', '-disposition:s:0', 'default', '-disposition:s:1', 'forced',
    baseSource,
  ]);

  await run(mkvmerge, [
    '--ui-language', 'en', '--output', source,
    '--chapters', chapterXml,
    '--attachment-name', 'font.ttf', '--attachment-description', 'original font', '--attachment-mime-type', 'font/ttf', '--attach-file', originalFont,
    '--attachment-name', 'cover.jpg', '--attachment-description', 'remove me', '--attachment-mime-type', 'image/jpeg', '--attach-file', originalCover,
    '--attachment-name', 'blob.bin', '--attachment-description', 'replace me', '--attachment-mime-type', 'application/octet-stream', '--attach-file', originalBlob,
    baseSource,
  ]);

  const sourceInfo = await inspectWithMkvmerge(mkvmerge, source, mkvextract);
  if (sourceInfo.tracks.filter((track) => track.type === 'video').length !== 1) throw new Error('MKV 识别未找到视频轨');
  if (sourceInfo.tracks.filter((track) => track.type === 'audio').length !== 2) throw new Error('MKV 识别未找到双音轨');
  if (sourceInfo.tracks.filter((track) => track.type === 'subtitles').length !== 2) throw new Error('MKV 识别未找到双字幕轨');
  if (!sourceInfo.tracks.some((track) => track.name === 'Original Japanese' && track.language === 'jpn')) throw new Error('MKV 识别没有保留音轨语言与名称');
  if (!sourceInfo.tracks.some((track) => track.type === 'subtitles' && track.forcedTrack)) throw new Error('MKV 识别没有读取强制轨标记');
  if (sourceInfo.attachments.length !== 3) throw new Error(`MKV 识别附件数错误：${sourceInfo.attachments.length}`);
  if (sourceInfo.chapterEntries !== 2 || sourceInfo.chapterEditions[0]?.chapters.length !== 2) throw new Error('MKV 识别没有读取完整章节树');

  const baseTask = {
    id: 'smoke-encode', engine: 'ffmpeg', featureId: 'video-transcode', sources: [source],
    outputPath: encoded, outputDirectory: temporaryRoot, parameters: parameters(),
  };
  const encodeEvents = await execute(baseTask);
  if (encodeEvents.some((event) => event.type === 'failed')) throw new Error(`正常转码失败：${encodeEvents.find((event) => event.type === 'failed').error}`);
  const encodedStat = await stat(encoded);
  if (encodedStat.size <= 0) throw new Error('正常转码没有生成有效输出文件');
  if (!encodeEvents.some((event) => event.type === 'progress')) throw new Error('正常转码没有回传进度事件');
  if (!encodeEvents.some((event) => event.type === 'complete')) throw new Error('正常转码没有完成事件');

  await execute({
    ...baseTask,
    id: 'smoke-audio-remux', featureId: 'audio-tools', outputPath: audioOutput,
    parameters: parameters({ outputFormat: 'mka', videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'disable' }),
  });
  const audioStat = await stat(audioOutput);
  if (audioStat.size <= 0) throw new Error('全部音轨提取没有生成有效 MKA');
  for (const [format, codec] of [['flac', 'flac'], ['mp3', 'libmp3lame']]) {
    const audioPath = path.join(temporaryRoot, `single-audio.${format}`);
    await execute({ ...baseTask, id: `smoke-${format}`, featureId: 'audio-tools', outputPath: audioPath,
      parameters: parameters({ outputFormat: format, audioCodec: codec, videoCodec: 'disable', subtitleMode: 'copy' }) });
    const audioInfo = await inspectWithMkvmerge(mkvmerge, audioPath, mkvextract);
    if (audioInfo.tracks.length !== 1 || audioInfo.tracks[0].type !== 'audio') throw new Error(`${format} 应仅输出第一条音轨`);
  }

  const selectedSourceTracks = sourceInfo.tracks.map((track) => ({
    ...track,
    key: `0:${track.id}`,
    sourceIndex: 0,
    selected: track.type === 'video'
      || (track.type === 'audio' && track.name === 'Original Japanese')
      || (track.type === 'subtitles' && track.forcedTrack),
    language: track.type === 'audio' && track.name === 'Original Japanese' ? 'ja' : track.language,
    name: track.type === 'audio' && track.name === 'Original Japanese' ? 'Primary Audio' : track.name,
  }));
  const attachmentOptions = sourceInfo.attachments.map((attachment) => ({
    ...attachment,
    key: `0:${attachment.id}`,
    sourceIndex: 0,
    selected: attachment.fileName !== 'cover.jpg',
    isNew: false,
    replacementPath: attachment.fileName === 'blob.bin' ? replacementBlob : undefined,
    fileName: attachment.fileName === 'font.ttf' ? 'font-renamed.ttf' : attachment.fileName === 'blob.bin' ? 'blob-replaced.bin' : attachment.fileName,
    contentType: attachment.fileName === 'font.ttf' ? 'font/otf' : attachment.contentType,
    description: attachment.fileName === 'font.ttf' ? 'edited font metadata' : attachment.description,
    originalFileName: attachment.fileName,
    originalContentType: attachment.contentType,
    originalDescription: attachment.description ?? '',
  }));
  attachmentOptions.push({
    id: -1, key: 'new-note', sourceIndex: -1, selected: true, isNew: true, externalPath: addedNote,
    fileName: 'new-note.txt', contentType: 'text/plain', size: (await stat(addedNote)).size, description: 'new attachment',
    originalFileName: 'new-note.txt', originalContentType: 'text/plain', originalDescription: '',
  });
  const chapterEditions = structuredClone(sourceInfo.chapterEditions);
  chapterEditions[0].chapters[0].displays[0].title = '编辑后的开场';
  chapterEditions[0].chapters[0].displays.push({ key: 'opening-en', title: 'Edited Opening', language: 'eng' });
  chapterEditions[0].chapters[0].children.push({ key: 'nested', start: '00:00:01.000', end: '00:00:02.000', hidden: false, enabled: true, displays: [{ key: 'nested-title', title: '嵌套段落', language: 'chi' }], children: [] });
  await execute({
    ...baseTask,
    id: 'smoke-mkv-mux', engine: 'mkvmerge', featureId: 'mkv-workshop', sources: [source], outputPath: muxOutput,
    parameters: parameters({ outputFormat: 'mkv', videoCodec: 'copy', audioCodec: 'copy', subtitleMode: 'copy' }),
    trackOptions: selectedSourceTracks,
    attachmentOptions,
    chapterEditions,
  });
  const muxStat = await stat(muxOutput);
  if (muxStat.size <= 0) throw new Error('逐轨 MKV 封装没有生成有效输出');
  const muxInfo = await inspectWithMkvmerge(mkvmerge, muxOutput, mkvextract);
  if (muxInfo.tracks.length !== 3) throw new Error(`逐轨 MKV 封装轨道数错误：${muxInfo.tracks.length}`);
  const primaryAudio = muxInfo.tracks.find((track) => track.type === 'audio');
  if (primaryAudio?.name !== 'Primary Audio' || primaryAudio.languageIetf !== 'ja') throw new Error('逐轨 MKV 封装未写入编辑后的语言或名称');
  if (!muxInfo.tracks.some((track) => track.type === 'subtitles' && track.forcedTrack)) throw new Error('逐轨 MKV 封装未写入强制字幕标记');
  const attachmentNames = muxInfo.attachments.map((attachment) => attachment.fileName).sort();
  if (attachmentNames.join('|') !== ['blob-replaced.bin', 'font-renamed.ttf', 'new-note.txt'].sort().join('|')) throw new Error(`附件增删改结果错误：${attachmentNames.join(', ')}`);
  const editedFont = muxInfo.attachments.find((attachment) => attachment.fileName === 'font-renamed.ttf');
  if (editedFont?.contentType !== 'font/otf' || editedFont.description !== 'edited font metadata') throw new Error('附件元数据修改没有写入输出');
  const editedChapter = muxInfo.chapterEditions[0]?.chapters[0];
  if (muxInfo.chapterEntries !== 3 || editedChapter?.displays[0]?.title !== '编辑后的开场' || editedChapter.children[0]?.displays[0]?.title !== '嵌套段落') throw new Error('嵌套章节编辑没有写入输出');
  const extractedReplacement = path.join(temporaryRoot, 'verified-replacement.bin');
  const extractedNote = path.join(temporaryRoot, 'verified-note.txt');
  await run(mkvextract, [muxOutput, 'attachments', `${muxInfo.attachments.find((attachment) => attachment.fileName === 'blob-replaced.bin').id}:${extractedReplacement}`, `${muxInfo.attachments.find((attachment) => attachment.fileName === 'new-note.txt').id}:${extractedNote}`]);
  if (await readFile(extractedReplacement, 'utf8') !== 'REPLACED ATTACHMENT CONTENT') throw new Error('附件内容替换结果不正确');
  if (await readFile(extractedNote, 'utf8') !== 'NEW ATTACHMENT CONTENT') throw new Error('新增附件内容不正确');

  const selectedForExtraction = muxInfo.tracks.filter((track) => track.type === 'audio' || track.type === 'subtitles').map((track) => ({
    ...track,
    key: `0:${track.id}`,
    sourceIndex: 0,
    selected: true,
    outputPath: track.type === 'audio' ? extractedAudio : extractedSubtitle,
  }));
  await execute({
    ...baseTask,
    id: 'smoke-mkv-extract', engine: 'mkvextract', featureId: 'track-extract', sources: [muxOutput],
    outputPath: extractedAudio, trackOptions: selectedForExtraction,
    parameters: parameters({ outputFormat: 'source', videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'copy' }),
  });
  const extractedAudioStat = await stat(extractedAudio);
  const extractedSubtitleStat = await stat(extractedSubtitle);
  if (extractedAudioStat.size <= 0 || extractedSubtitleStat.size <= 0) throw new Error('选择轨道提取没有生成全部输出');
  if (!(await readFile(extractedSubtitle, 'utf8')).includes('Forced subtitle test')) throw new Error('提取的字幕内容不正确');

  await execute({
    ...baseTask,
    id: 'smoke-gif', featureId: 'gif-image', outputPath: gifOutput,
    parameters: parameters({ outputFormat: 'gif', videoCodec: 'gif', audioCodec: 'disable', subtitleMode: 'copy', resolution: '160:-2', framerate: '10', pixelFormat: 'source' }),
  });
  const gifStat = await stat(gifOutput);
  if (gifStat.size <= 0) throw new Error('GIF 任务没有生成有效输出');

  await execute({
    ...baseTask,
    id: 'smoke-trim', featureId: 'lossless-trim', outputPath: trimOutput,
    parameters: parameters({ outputFormat: 'mkv', videoCodec: 'copy', audioCodec: 'copy', subtitleMode: 'copy', trimStart: '00:00:01', trimEnd: '00:00:03' }),
  });
  const trimStat = await stat(trimOutput);
  if (trimStat.size <= 0) throw new Error('无损剪切没有生成有效输出');

  let cancellationRequested = false;
  const cancelEvents = await execute({
    ...baseTask,
    id: 'smoke-cancel',
    outputPath: cancelledOutput,
    parameters: parameters({ customInputArgs: '-re' }),
  }, (event, queue) => {
    if (event.type === 'progress' && !cancellationRequested) {
      cancellationRequested = queue.cancel('smoke-cancel');
    }
  });
  if (!cancellationRequested) throw new Error('运行中任务没有接受取消请求');
  if (!cancelEvents.some((event) => event.status === 'cancelled')) throw new Error('取消任务没有回传取消状态');
  try {
    await stat(cancelledOutput);
    throw new Error('取消任务留下了新的不完整输出文件');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const errorEvents = await execute({
    ...baseTask,
    id: 'smoke-error',
    sources: [path.join(temporaryRoot, 'missing-input.mkv')],
    outputPath: failedOutput,
  });
  const failure = errorEvents.find((event) => event.type === 'failed');
  if (!failure?.error) throw new Error('无效输入没有回传可读错误');

  console.log(JSON.stringify({
    ffmpeg,
    ffprobe,
    mkvmerge,
    mkvextract,
    mkvpropedit,
    encode: { outputBytes: encodedStat.size, progressEvents: encodeEvents.filter((event) => event.type === 'progress').length },
    features: {
      audioTrackExtractionBytes: audioStat.size,
      mkvIdentifiedTracks: sourceInfo.tracks.length,
      mkvMuxBytes: muxStat.size,
      mkvMuxTracks: muxInfo.tracks.length,
      mkvEditedAttachments: muxInfo.attachments.length,
      mkvEditedChapters: muxInfo.chapterEntries,
      selectedAudioExtractionBytes: extractedAudioStat.size,
      selectedSubtitleExtractionBytes: extractedSubtitleStat.size,
      gifBytes: gifStat.size,
      trimBytes: trimStat.size,
    },
    cancel: { accepted: cancellationRequested, terminalStatus: 'cancelled' },
    error: { reported: true, message: failure.error.slice(0, 160) },
  }, null, 2));
} finally {
  const safePrefix = path.join(tmpdir(), 'dahe-toolbox-smoke-').toLowerCase();
  if (process.env.DAHE_KEEP_SMOKE === '1') {
    console.error(`保留集成测试目录：${temporaryRoot}`);
  } else if (path.resolve(temporaryRoot).toLowerCase().startsWith(safePrefix)) {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}
