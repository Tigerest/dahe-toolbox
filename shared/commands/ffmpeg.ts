import { parseTrimRange } from '../time';
import type { ExecutionTask, TaskParameters } from '../types';
import { parseArgumentString } from './arguments';

export interface FfmpegCommandOptions {
  /** ffconcat list that replaces the individual inputs of a merge task. */
  concatListPath?: string;
  /** Adds the machine-readable progress output the queue parses. Left out of the command shown to users. */
  reportProgress?: boolean;
}

/** Settings that FFmpeg cannot combine, as a message for the user. */
export function parameterConflict(parameters: TaskParameters): string | undefined {
  if (parameters.subtitleMode === 'burn') return '当前版本尚未支持字幕烧录，请选择保留软字幕或不输出字幕。';
  if (parameters.videoCodec === 'copy' && parameters.deinterlace) return '反交错需要重新编码视频，请选择视频编码器。';
  if (parameters.audioCodec === 'copy' && parameters.audioNormalize) return '响度标准化需要重新编码音频，请选择音频编码器。';
  return undefined;
}

/** Merge tasks read their inputs from an ffconcat list file, all others name them on the command line. */
export function usesConcatList(task: ExecutionTask): boolean {
  return task.featureId === 'video-merge' && task.sources.length > 1;
}

const isCustom = (value: string): boolean => Boolean(value) && value !== 'source';

function inputArgs(task: ExecutionTask, concatListPath?: string): string[] {
  const p = task.parameters;
  return [
    ...(p.hardwareDecode === 'auto' && p.videoCodec !== 'disable' ? ['-hwaccel', 'auto'] : []),
    ...(p.trimStart.trim() ? ['-ss', p.trimStart.trim()] : []),
    ...parseArgumentString(p.customInputArgs),
    ...(concatListPath
      ? ['-f', 'concat', '-safe', '0', '-i', concatListPath]
      : task.sources.flatMap((source) => ['-i', source])),
  ];
}

/** `-ss` before the input resets timestamps to zero, so the end point becomes a duration. */
function trimEndArgs(parameters: TaskParameters): string[] {
  const { start, end } = parseTrimRange(parameters);
  if (end === undefined) return [];
  if (start === undefined) return ['-to', parameters.trimEnd.trim()];
  return ['-t', String(Number((end - start).toFixed(6)))];
}

function streamMapArgs(task: ExecutionTask): string[] {
  if (task.featureId === 'audio-tools') return ['-map', task.parameters.outputFormat === 'mka' ? '0:a' : '0:a:0'];
  if (task.featureId === 'gif-image') return ['-map', '0:V:0'];
  // Cover art is a video stream; re-encoding it as one breaks most containers.
  return ['-map', '0:v?', '-map', '-0:v:disp:attached_pic?', '-map', '0:a?', '-map', '0:s?'];
}

function rateControlArgs({ videoCodec, rateControl, videoBitrate, quality: requested }: TaskParameters): string[] {
  const quality = String(Math.max(0, Math.min(63, requested)));
  if (videoCodec.endsWith('_nvenc')) {
    if (rateControl === 'CBR' && videoBitrate) return ['-rc:v', 'cbr', '-b:v', videoBitrate];
    if (rateControl === 'VBR' && videoBitrate) return ['-rc:v', 'vbr', '-cq:v', quality, '-b:v', videoBitrate];
    return ['-rc:v', 'vbr', '-cq:v', quality];
  }
  if (videoCodec.endsWith('_qsv')) return videoBitrate ? ['-b:v', videoBitrate] : ['-global_quality:v', quality];
  if (videoCodec.endsWith('_amf')) return videoBitrate ? ['-b:v', videoBitrate] : ['-qp_i', quality, '-qp_p', quality];
  if (rateControl === 'CBR' || rateControl === 'VBR') return videoBitrate ? ['-b:v', videoBitrate] : [];
  if (rateControl === 'CQP') return ['-qp', quality];
  if (rateControl === 'CRF') return ['-crf', quality];
  return [];
}

function videoArgs(task: ExecutionTask): string[] {
  const p = task.parameters;
  if (p.videoCodec === 'disable' || task.featureId === 'audio-tools') return ['-vn'];
  if (p.videoCodec === 'copy') return ['-c:v', 'copy'];
  const acceptsSpeedPreset = p.videoCodec === 'libx264' || p.videoCodec === 'libx265';
  const filters = [
    ...(p.deinterlace ? ['yadif'] : []),
    ...(isCustom(p.resolution) ? [`scale=${p.resolution}`] : []),
  ];
  return [
    '-c:v', p.videoCodec,
    ...rateControlArgs(p),
    ...(acceptsSpeedPreset && p.encoderPreset ? ['-preset', p.encoderPreset] : []),
    ...(isCustom(p.pixelFormat) ? ['-pix_fmt', p.pixelFormat] : []),
    ...(isCustom(p.framerate) ? ['-r', p.framerate] : []),
    ...(filters.length ? ['-vf', filters.join(',')] : []),
    ...parseArgumentString(p.customVideoArgs),
  ];
}

function audioArgs(task: ExecutionTask): string[] {
  const p = task.parameters;
  if (p.audioCodec === 'disable' || task.featureId === 'gif-image') return ['-an'];
  if (p.audioCodec === 'copy') return ['-c:a', 'copy'];
  const lossless = p.audioCodec === 'flac' || p.audioCodec.startsWith('pcm_');
  return [
    '-c:a', p.audioCodec,
    ...(p.audioBitrate && !lossless ? ['-b:a', p.audioBitrate] : []),
    ...(isCustom(p.sampleRate) ? ['-ar', p.sampleRate] : []),
    ...(isCustom(p.channelLayout) ? ['-ac', p.channelLayout] : []),
    ...(p.audioNormalize ? ['-af', 'loudnorm=I=-16:LRA=11:TP=-1.5'] : []),
    ...parseArgumentString(p.customAudioArgs),
  ];
}

function subtitleArgs(task: ExecutionTask): string[] {
  const { subtitleMode, outputFormat } = task.parameters;
  if (subtitleMode === 'disable' || task.featureId === 'audio-tools' || task.featureId === 'gif-image') return ['-sn'];
  return ['-c:s', outputFormat === 'mp4' || outputFormat === 'mov' ? 'mov_text' : 'copy'];
}

function containerArgs({ outputFormat }: TaskParameters): string[] {
  if (outputFormat === 'jpg' || outputFormat === 'jpeg') return ['-frames:v', '1', '-update', '1'];
  if (outputFormat === 'gif') return ['-loop', '0'];
  return [];
}

export function buildFfmpegArgs(task: ExecutionTask, options: FfmpegCommandOptions = {}): string[] {
  const p = task.parameters;
  const conflict = parameterConflict(p);
  if (conflict) throw new Error(conflict);
  return [
    '-hide_banner',
    ...(options.reportProgress ? ['-loglevel', 'warning', '-stats_period', '0.5', '-nostats', '-progress', 'pipe:1'] : []),
    p.overwrite ? '-y' : '-n',
    ...inputArgs(task, options.concatListPath),
    ...trimEndArgs(p),
    ...streamMapArgs(task),
    ...videoArgs(task),
    ...audioArgs(task),
    ...subtitleArgs(task),
    ...containerArgs(p),
    ...parseArgumentString(p.customOutputArgs),
    task.outputPath,
  ];
}
