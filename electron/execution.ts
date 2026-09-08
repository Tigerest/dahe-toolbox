import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspectWithMkvmerge } from './mkvInspection';
import { attachmentMetadataChanged, safeAttachmentMime, serializeChapterXml } from './mkvResources';

export interface ExecutionParameters {
  outputFormat: string;
  overwrite: boolean;
  preserveTimestamp: boolean;
  hardwareDecode: 'auto' | 'off';
  trimStart: string;
  trimEnd: string;
  videoCodec: string;
  rateControl: 'CRF' | 'CQP' | 'CBR' | 'VBR' | 'auto';
  quality: number;
  videoBitrate: string;
  encoderPreset: string;
  resolution: string;
  framerate: string;
  pixelFormat: string;
  audioCodec: string;
  audioBitrate: string;
  sampleRate: string;
  channelLayout: string;
  subtitleMode: 'copy' | 'burn' | 'disable';
  deinterlace: boolean;
  audioNormalize: boolean;
  customInputArgs: string;
  customVideoArgs: string;
  customAudioArgs: string;
  customOutputArgs: string;
}

export interface ExecutionTask {
  id: string;
  engine: 'ffmpeg' | 'mkvmerge' | 'mkvextract';
  featureId: string;
  sources: string[];
  outputPath: string;
  outputDirectory: string;
  parameters: ExecutionParameters;
  trackOptions?: ExecutionTrackOption[];
  attachmentOptions?: ExecutionAttachmentOption[];
  chapterEditions?: ExecutionChapterEdition[];
}

export interface ExecutionTrackOption {
  key: string;
  sourceIndex: number;
  id: number;
  type: 'video' | 'audio' | 'subtitles' | 'buttons' | 'unknown';
  selected: boolean;
  language: string;
  name: string;
  defaultTrack: boolean;
  forcedTrack: boolean;
  outputPath?: string;
}

export interface ExecutionAttachmentOption {
  key: string;
  sourceIndex: number;
  id: number;
  uid?: string;
  selected: boolean;
  isNew: boolean;
  fileName: string;
  contentType: string;
  size: number;
  description?: string;
  externalPath?: string;
  replacementPath?: string;
  originalFileName: string;
  originalContentType: string;
  originalDescription: string;
}

export interface ExecutionChapterDisplay {
  key: string;
  title: string;
  language: string;
  languageIetf?: string;
  country?: string;
}

export interface ExecutionChapterAtom {
  key: string;
  uid?: string;
  start: string;
  end?: string;
  hidden: boolean;
  enabled: boolean;
  displays: ExecutionChapterDisplay[];
  children: ExecutionChapterAtom[];
}

export interface ExecutionChapterEdition {
  key: string;
  sourceIndex: number;
  uid?: string;
  defaultEdition: boolean;
  hidden: boolean;
  ordered: boolean;
  chapters: ExecutionChapterAtom[];
}

export interface TaskExecutionEvent {
  taskId: string;
  type: 'status' | 'progress' | 'log' | 'complete' | 'failed';
  status?: 'running' | 'completed' | 'failed' | 'cancelled';
  progress?: number;
  speed?: string;
  fps?: string;
  etaSeconds?: number;
  outputBytes?: number;
  message?: string;
  error?: string;
}

export interface ExecutionTools {
  ffmpeg?: string;
  ffprobe?: string;
  mkvmerge?: string;
  mkvextract?: string;
  mkvpropedit?: string;
}

type Emit = (event: TaskExecutionEvent) => void;

interface ActiveJob {
  child: ChildProcessWithoutNullStreams;
  cancelled: boolean;
}

export function parseArgumentString(value: string): string[] {
  const result: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (const char of value.trim()) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }
    if (char === '\\' && quote === '"') {
      escaping = true;
      continue;
    }
    if ((char === '"' || char === "'") && (!quote || quote === char)) {
      quote = quote ? null : char;
      continue;
    }
    if (/\s/.test(char) && !quote) {
      if (current) result.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  if (escaping) current += '\\';
  if (quote) throw new Error('自定义参数包含未闭合的引号');
  if (current) result.push(current);
  return result;
}

function parseTimestamp(value: string): number | null {
  const match = value.trim().match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function trimEndArgs(start: string, end: string): string[] {
  if (!end) return [];
  if (!start) return ['-to', end];
  const startSeconds = parseTimestamp(start);
  const endSeconds = parseTimestamp(end);
  if (startSeconds == null || endSeconds == null) {
    throw new Error('剪辑时间格式无效，请使用 HH:MM:SS.mmm');
  }
  if (endSeconds <= startSeconds) throw new Error('剪辑终点必须晚于剪辑起点');
  return ['-t', String(Number((endSeconds - startSeconds).toFixed(6)))];
}

function isHardwareEncoder(codec: string): boolean {
  return /_(?:nvenc|qsv|amf)$/.test(codec);
}

function isSoftwarePresetEncoder(codec: string): boolean {
  return codec === 'libx264' || codec === 'libx265';
}

function rateControlArgs(parameters: ExecutionParameters): string[] {
  const codec = parameters.videoCodec;
  const quality = String(Math.max(0, Math.min(63, parameters.quality)));
  if (codec.endsWith('_nvenc')) {
    if (parameters.rateControl === 'CBR' && parameters.videoBitrate) return ['-rc:v', 'cbr', '-b:v', parameters.videoBitrate];
    if (parameters.rateControl === 'VBR' && parameters.videoBitrate) return ['-rc:v', 'vbr', '-cq:v', quality, '-b:v', parameters.videoBitrate];
    return ['-rc:v', 'vbr', '-cq:v', quality];
  }
  if (codec.endsWith('_qsv')) {
    if (parameters.videoBitrate) return ['-b:v', parameters.videoBitrate];
    return ['-global_quality:v', quality];
  }
  if (codec.endsWith('_amf')) {
    if (parameters.videoBitrate) return ['-b:v', parameters.videoBitrate];
    return ['-qp_i', quality, '-qp_p', quality];
  }
  if (parameters.rateControl === 'CBR' || parameters.rateControl === 'VBR') {
    return parameters.videoBitrate ? ['-b:v', parameters.videoBitrate] : [];
  }
  if (parameters.rateControl === 'CQP') return ['-qp', quality];
  if (parameters.rateControl === 'CRF') return ['-crf', quality];
  return [];
}

function buildVideoFilterArgs(parameters: ExecutionParameters): string[] {
  const videoFilters: string[] = [];
  if (parameters.deinterlace) videoFilters.push('yadif');
  if (parameters.resolution && parameters.resolution !== 'source') videoFilters.push(`scale=${parameters.resolution}`);
  if (parameters.subtitleMode === 'burn') {
    throw new Error('烧录字幕需要先在轨道面板中选择字幕轨道');
  }

  return videoFilters.length ? ['-vf', videoFilters.join(',')] : [];
}

export function buildFfmpegArgs(task: ExecutionTask, concatListPath?: string): string[] {
  const p = task.parameters;
  if (p.videoCodec === 'copy' && p.deinterlace) throw new Error('反交错需要重新编码视频，不能与视频流复制同时使用');
  if (p.audioCodec === 'copy' && p.audioNormalize) throw new Error('响度标准化需要重新编码音频，不能与音频流复制同时使用');
  const args = [
    '-hide_banner',
    '-loglevel', 'warning',
    '-stats_period', '0.5',
    '-nostats',
    '-progress', 'pipe:1',
    p.overwrite ? '-y' : '-n',
  ];

  if (p.hardwareDecode === 'auto' && p.videoCodec !== 'disable') args.push('-hwaccel', 'auto');
  if (p.trimStart) args.push('-ss', p.trimStart);
  args.push(...parseArgumentString(p.customInputArgs));

  if (concatListPath) args.push('-f', 'concat', '-safe', '0', '-i', concatListPath);
  else for (const source of task.sources) args.push('-i', source);

  args.push(...trimEndArgs(p.trimStart, p.trimEnd));
  if (task.featureId === 'audio-tools') {
    args.push('-map', p.outputFormat === 'mka' ? '0:a' : '0:a:0');
  } else if (task.featureId === 'gif-image') {
    args.push('-map', '0:V:0');
  } else if (task.featureId === 'mkv-workshop') {
    task.sources.forEach((_source, index) => args.push('-map', `${index}:v?`, '-map', `-${index}:v:disp:attached_pic?`, '-map', `${index}:a?`, '-map', `${index}:s?`));
  } else {
    args.push('-map', '0:v?', '-map', '-0:v:disp:attached_pic?', '-map', '0:a?', '-map', '0:s?');
  }

  if (p.videoCodec === 'disable' || task.featureId === 'audio-tools') args.push('-vn');
  else if (p.videoCodec === 'copy') args.push('-c:v', 'copy');
  else {
    args.push('-c:v', p.videoCodec);
    args.push(...rateControlArgs(p));
    if (isSoftwarePresetEncoder(p.videoCodec) && p.encoderPreset) args.push('-preset', p.encoderPreset);
    if (p.pixelFormat && p.pixelFormat !== 'source') args.push('-pix_fmt', p.pixelFormat);
    if (p.framerate && p.framerate !== 'source') args.push('-r', p.framerate);
    args.push(...buildVideoFilterArgs(p));
    args.push(...parseArgumentString(p.customVideoArgs));
  }

  if (p.audioCodec === 'disable' || task.featureId === 'gif-image') args.push('-an');
  else if (p.audioCodec === 'copy') args.push('-c:a', 'copy');
  else {
    args.push('-c:a', p.audioCodec);
    if (p.audioBitrate && p.audioCodec !== 'flac' && !p.audioCodec.startsWith('pcm_')) args.push('-b:a', p.audioBitrate);
    if (p.sampleRate && p.sampleRate !== 'source') args.push('-ar', p.sampleRate);
    if (p.channelLayout && p.channelLayout !== 'source') args.push('-ac', p.channelLayout);
    if (p.audioNormalize) args.push('-af', 'loudnorm=I=-16:LRA=11:TP=-1.5');
    args.push(...parseArgumentString(p.customAudioArgs));
  }

  if (p.subtitleMode === 'disable' || ['audio-tools', 'gif-image'].includes(task.featureId)) args.push('-sn');
  else if (p.subtitleMode === 'copy') {
    args.push('-c:s', p.outputFormat === 'mp4' || p.outputFormat === 'mov' ? 'mov_text' : 'copy');
  }

  if (p.outputFormat === 'jpg' || p.outputFormat === 'jpeg') args.push('-frames:v', '1', '-update', '1');
  if (p.outputFormat === 'gif') args.push('-loop', '0');
  args.push(...parseArgumentString(p.customOutputArgs));
  args.push(task.outputPath);
  return args;
}

const selectorByType: Partial<Record<ExecutionTrackOption['type'], { list: string; none: string }>> = {
  video: { list: '--video-tracks', none: '--no-video' },
  audio: { list: '--audio-tracks', none: '--no-audio' },
  subtitles: { list: '--subtitle-tracks', none: '--no-subtitles' },
  buttons: { list: '--button-tracks', none: '--no-buttons' },
};

function normalizedLanguage(value: string): string {
  const trimmed = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{0,34}$/.test(trimmed) ? trimmed : 'und';
}

export function buildMkvmergeArgs(task: ExecutionTask, chapterFilePath?: string): string[] {
  const args = ['--ui-language', 'en', '--output', task.outputPath];
  if (task.chapterEditions !== undefined && task.chapterEditions.length && chapterFilePath) {
    args.push('--chapters', chapterFilePath);
  }
  for (const attachment of (task.attachmentOptions ?? []).filter((item) => item.selected && (item.isNew || item.replacementPath))) {
    const attachmentPath = attachment.isNew ? attachment.externalPath : attachment.replacementPath;
    if (!attachmentPath) throw new Error(`附件“${attachment.fileName}”缺少源文件路径`);
    args.push('--attachment-name', attachment.fileName.slice(0, 500));
    args.push('--attachment-description', (attachment.description ?? '').slice(0, 1000));
    args.push('--attachment-mime-type', safeAttachmentMime(attachment.contentType));
    args.push('--attach-file', attachmentPath);
  }
  task.sources.forEach((source, sourceIndex) => {
    const configured = (task.trackOptions ?? []).filter((track) => track.sourceIndex === sourceIndex);
    if (configured.length) {
      for (const [type, selector] of Object.entries(selectorByType)) {
        const tracks = configured.filter((track) => track.type === type);
        if (!tracks.length) continue;
        const selected = tracks.filter((track) => track.selected);
        if (selected.length) args.push(selector!.list, selected.map((track) => track.id).join(','));
        else args.push(selector!.none);
      }
      for (const track of configured.filter((item) => item.selected)) {
        args.push('--language', `${track.id}:${normalizedLanguage(track.language)}`);
        args.push('--track-name', `${track.id}:${track.name.slice(0, 500)}`);
        args.push('--default-track-flag', `${track.id}:${track.defaultTrack ? '1' : '0'}`);
        args.push('--forced-display-flag', `${track.id}:${track.forcedTrack ? '1' : '0'}`);
      }
    }
    const configuredAttachments = (task.attachmentOptions ?? []).filter((attachment) => !attachment.isNew && attachment.sourceIndex === sourceIndex);
    if (configuredAttachments.length) {
      const copiedAttachments = configuredAttachments.filter((attachment) => attachment.selected && !attachment.replacementPath);
      if (copiedAttachments.length) args.push('--attachments', copiedAttachments.map((attachment) => attachment.id).join(','));
      else args.push('--no-attachments');
    }
    if (task.chapterEditions !== undefined) args.push('--no-chapters');
    args.push(source);
  });
  return args;
}

export function buildMkvextractArgs(task: ExecutionTask): string[] {
  if (task.sources.length !== 1) throw new Error('单个提取任务只能包含一个 MKV 输入文件');
  const selected = (task.trackOptions ?? []).filter((track) => track.selected);
  if (!selected.length) throw new Error('请至少选择一条要提取的轨道');
  if (selected.some((track) => track.sourceIndex !== 0 || !track.outputPath)) {
    throw new Error('提取轨道配置不完整');
  }
  return [
    task.sources[0],
    'tracks',
    ...selected.map((track) => `${track.id}:${track.outputPath}`),
  ];
}

async function probeDuration(ffprobe: string | undefined, sources: string[]): Promise<number> {
  if (!ffprobe) return 0;
  const durations = await Promise.all(sources.map((source) => new Promise<number>((resolve) => {
    const child = spawn(ffprobe, [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', source,
    ], { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); resolve(0); }, 5000);
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
    child.once('error', () => { clearTimeout(timer); resolve(0); });
    child.once('close', () => { clearTimeout(timer); resolve(Number.parseFloat(output) || 0); });
  })));
  return durations.reduce((sum, duration) => sum + duration, 0);
}

async function createConcatList(sources: string[]): Promise<{ directory: string; listPath: string }> {
  const directory = await mkdtemp(path.join(tmpdir(), 'media-forge-concat-'));
  const listPath = path.join(directory, 'inputs.ffconcat');
  const escape = (value: string) => value.replaceAll("'", "'\\''");
  const content = ['ffconcat version 1.0', ...sources.map((source) => `file '${escape(source)}'`)].join('\n');
  await writeFile(listPath, content, 'utf8');
  return { directory, listPath };
}

function humanError(stderr: string, fallback: string): string {
  const lines = stderr.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const meaningful = lines.filter((line) => !line.startsWith('frame=') && !line.startsWith('['));
  return (meaningful.slice(-4).join('\n') || lines.slice(-4).join('\n') || fallback).slice(0, 4000);
}

export class ExecutionQueue {
  private activeJobs = new Map<string, ActiveJob>();
  private queuedIds = new Set<string>();
  private cancelRequests = new Set<string>();
  private running = false;

  isRunning(): boolean { return this.running; }

  start(tasks: ExecutionTask[], tools: ExecutionTools, emit: Emit): { accepted: boolean; error?: string } {
    if (this.running) return { accepted: false, error: '已有任务队列正在运行' };
    if (!tasks.length) return { accepted: false, error: '没有等待执行的任务' };
    if (new Set(tasks.map((task) => task.id)).size !== tasks.length) {
      return { accepted: false, error: '任务队列包含重复的任务标识' };
    }
    this.queuedIds = new Set(tasks.map((task) => task.id));
    this.cancelRequests.clear();
    this.running = true;
    void this.runSequentially(tasks, tools, emit);
    return { accepted: true };
  }

  cancel(taskId: string): boolean {
    const job = this.activeJobs.get(taskId);
    if (!job && !this.queuedIds.has(taskId)) return false;
    this.cancelRequests.add(taskId);
    if (job) {
      job.cancelled = true;
      try { job.child.stdin.write('q\n'); } catch { job.child.kill(); }
      setTimeout(() => {
        if (this.activeJobs.has(taskId)) job.child.kill();
      }, 1500);
    }
    return true;
  }

  private async runSequentially(tasks: ExecutionTask[], tools: ExecutionTools, emit: Emit): Promise<void> {
    try {
      for (const task of tasks) {
        if (this.cancelRequests.has(task.id)) {
          this.queuedIds.delete(task.id);
          this.cancelRequests.delete(task.id);
          emit({ taskId: task.id, type: 'status', status: 'cancelled' });
          continue;
        }
        await this.runTask(task, tools, emit);
      }
    } finally {
      this.queuedIds.clear();
      this.cancelRequests.clear();
      this.running = false;
    }
  }

  private async runTask(task: ExecutionTask, tools: ExecutionTools, emit: Emit): Promise<void> {
    emit({ taskId: task.id, type: 'status', status: 'running' });
    try {
      if (this.cancelRequests.has(task.id)) throw new Error('任务已取消');
      if (!task.sources.length) throw new Error('任务没有输入文件');
      await mkdir(path.dirname(task.outputPath), { recursive: true });
      for (const track of task.trackOptions ?? []) {
        if (track.selected && track.outputPath) await mkdir(path.dirname(track.outputPath), { recursive: true });
      }
      if (this.cancelRequests.has(task.id)) throw new Error('任务已取消');
      if (task.engine === 'ffmpeg') await this.runFfmpeg(task, tools, emit);
      else if (task.engine === 'mkvmerge') await this.runMkvmerge(task, tools, emit);
      else await this.runMkvextract(task, tools, emit);
    } catch (error) {
      const active = this.activeJobs.get(task.id);
      const cancelled = active?.cancelled || this.cancelRequests.has(task.id);
      emit(cancelled
        ? { taskId: task.id, type: 'status', status: 'cancelled' }
        : { taskId: task.id, type: 'failed', status: 'failed', error: error instanceof Error ? error.message : String(error) });
    } finally {
      this.activeJobs.delete(task.id);
      this.queuedIds.delete(task.id);
      this.cancelRequests.delete(task.id);
    }
  }

  private async runFfmpeg(task: ExecutionTask, tools: ExecutionTools, emit: Emit): Promise<void> {
    if (!tools.ffmpeg) throw new Error('未检测到 FFmpeg 核心');
    const duration = await probeDuration(tools.ffprobe, task.sources);
    if (this.cancelRequests.has(task.id)) throw new Error('任务已取消');
    let outputExisted = true;
    try { await stat(task.outputPath); } catch { outputExisted = false; }
    let completed = false;
    let concat: { directory: string; listPath: string } | undefined;
    if (task.featureId === 'video-merge' && task.sources.length > 1) concat = await createConcatList(task.sources);
    const args = buildFfmpegArgs(task, concat?.listPath);

    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(tools.ffmpeg!, args, {
          windowsHide: true,
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        const job: ActiveJob = { child, cancelled: false };
        this.activeJobs.set(task.id, job);
        let progressBuffer = '';
        let stderr = '';
        let packet: Record<string, string> = {};

        child.stdout.on('data', (chunk: Buffer) => {
          progressBuffer += chunk.toString('utf8');
          const lines = progressBuffer.split(/\r?\n/);
          progressBuffer = lines.pop() ?? '';
          for (const line of lines) {
            const separator = line.indexOf('=');
            if (separator < 0) continue;
            packet[line.slice(0, separator)] = line.slice(separator + 1);
            if (line.startsWith('progress=')) {
              const outSeconds = parseTimestamp(packet.out_time ?? '') ?? 0;
              const progress = duration > 0 ? Math.min(100, Math.max(0, outSeconds / duration * 100)) : 0;
              const speedValue = Number.parseFloat(packet.speed ?? '');
              const etaSeconds = duration > 0 && speedValue > 0 ? Math.max(0, (duration - outSeconds) / speedValue) : undefined;
              emit({
                taskId: task.id,
                type: 'progress',
                progress: packet.progress === 'end' ? 100 : progress,
                speed: packet.speed,
                fps: packet.fps,
                etaSeconds,
                outputBytes: Number.parseInt(packet.total_size ?? '', 10) || undefined,
              });
              packet = {};
            }
          }
        });
        child.stderr.on('data', (chunk: Buffer) => {
          stderr = `${stderr}${chunk.toString('utf8')}`.slice(-64 * 1024);
        });
        child.once('error', (error) => reject(error));
        child.once('close', (code) => {
          if (job.cancelled) return reject(new Error('任务已取消'));
          if (code === 0) return resolve();
          reject(new Error(humanError(stderr, `FFmpeg 退出码 ${code ?? 'unknown'}`)));
        });
      });

      if (task.parameters.preserveTimestamp) {
        const sourceStat = await stat(task.sources[0]);
        await utimes(task.outputPath, sourceStat.atime, sourceStat.mtime).catch(() => undefined);
      }
      completed = true;
      emit({ taskId: task.id, type: 'complete', status: 'completed', progress: 100 });
    } finally {
      if (concat) await rm(concat.directory, { recursive: true, force: true }).catch(() => undefined);
      if (!completed && !outputExisted) await rm(task.outputPath, { force: true }).catch(() => undefined);
    }
  }

  private async runMkvmerge(task: ExecutionTask, tools: ExecutionTools, emit: Emit): Promise<void> {
    if (!tools.mkvmerge) throw new Error('未检测到 mkvmerge 核心');
    let outputExisted = true;
    try { await stat(task.outputPath); } catch { outputExisted = false; }
    if (outputExisted && !task.parameters.overwrite) throw new Error('输出文件已存在；如需替换，请开启“允许覆盖”');
    let completed = false;
    const chapterDirectory = task.chapterEditions?.length ? await mkdtemp(path.join(tmpdir(), 'dahe-chapters-write-')) : undefined;
    const chapterFilePath = chapterDirectory ? path.join(chapterDirectory, 'chapters.xml') : undefined;
    if (chapterFilePath) await writeFile(chapterFilePath, serializeChapterXml(task.chapterEditions!), 'utf8');
    try {
      await new Promise<void>((resolve, reject) => {
      const child = spawn(tools.mkvmerge!, buildMkvmergeArgs(task, chapterFilePath), {
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const job: ActiveJob = { child, cancelled: false };
      this.activeJobs.set(task.id, job);
      let output = '';
      const consume = (chunk: Buffer) => {
        output = `${output}${chunk.toString('utf8')}`.slice(-64 * 1024);
        const matches = [...output.matchAll(/Progress:\s*(\d+)%/gi)];
        const latest = matches.at(-1);
        if (latest) emit({ taskId: task.id, type: 'progress', progress: Number(latest[1]) });
      };
      child.stdout.on('data', consume);
      child.stderr.on('data', consume);
      child.once('error', reject);
      child.once('close', (code) => {
        if (job.cancelled) return reject(new Error('任务已取消'));
        if (code === 0 || code === 1) return resolve();
        reject(new Error(humanError(output, `mkvmerge 退出码 ${code ?? 'unknown'}`)));
      });
      });
      await this.updateAttachmentMetadata(task, tools, emit);
      if (task.parameters.preserveTimestamp) {
        const sourceStat = await stat(task.sources[0]);
        await utimes(task.outputPath, sourceStat.atime, sourceStat.mtime).catch(() => undefined);
      }
      completed = true;
      emit({ taskId: task.id, type: 'complete', status: 'completed', progress: 100 });
    } finally {
      if (chapterDirectory) await rm(chapterDirectory, { recursive: true, force: true }).catch(() => undefined);
      if (!completed && !outputExisted) await rm(task.outputPath, { force: true }).catch(() => undefined);
    }
  }

  private async updateAttachmentMetadata(task: ExecutionTask, tools: ExecutionTools, emit: Emit): Promise<void> {
    const copied = (task.attachmentOptions ?? []).filter((attachment) => attachment.selected && !attachment.isNew && !attachment.replacementPath);
    if (!copied.some(attachmentMetadataChanged)) return;
    if (!tools.mkvmerge || !tools.mkvpropedit) throw new Error('附件元数据编辑需要 mkvmerge 与 mkvpropedit 核心');
    const outputInfo = await inspectWithMkvmerge(tools.mkvmerge, task.outputPath);
    const unused = new Set(outputInfo.attachments.map((_attachment, index) => index));
    const updates: Array<{ option: ExecutionAttachmentOption; id: number }> = [];
    for (const option of copied) {
      let match = outputInfo.attachments.findIndex((attachment, index) => unused.has(index)
        && attachment.fileName === option.originalFileName
        && attachment.contentType === option.originalContentType
        && attachment.size === option.size);
      if (match < 0) match = outputInfo.attachments.findIndex((_attachment, index) => unused.has(index));
      if (match < 0) throw new Error(`无法在输出文件中定位附件“${option.originalFileName}”`);
      unused.delete(match);
      if (attachmentMetadataChanged(option)) updates.push({ option, id: outputInfo.attachments[match].id });
    }
    if (!updates.length) return;
    const args = [task.outputPath];
    for (const { option, id } of updates) {
      args.push('--attachment-name', option.fileName.slice(0, 500));
      args.push('--attachment-description', (option.description ?? '').slice(0, 1000));
      args.push('--attachment-mime-type', safeAttachmentMime(option.contentType));
      args.push('--update-attachment', String(id));
    }
    emit({ taskId: task.id, type: 'progress', progress: 98 });
    await new Promise<void>((resolve, reject) => {
      const child = spawn(tools.mkvpropedit!, args, { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      const job: ActiveJob = { child, cancelled: false };
      this.activeJobs.set(task.id, job);
      let output = '';
      const consume = (chunk: Buffer) => { output = `${output}${chunk.toString('utf8')}`.slice(-64 * 1024); };
      child.stdout.on('data', consume);
      child.stderr.on('data', consume);
      child.once('error', reject);
      child.once('close', (code) => {
        if (job.cancelled) return reject(new Error('任务已取消'));
        if (code === 0 || code === 1) return resolve();
        reject(new Error(humanError(output, `mkvpropedit 退出码 ${code ?? 'unknown'}`)));
      });
    });
  }

  private async runMkvextract(task: ExecutionTask, tools: ExecutionTools, emit: Emit): Promise<void> {
    if (!tools.mkvextract) throw new Error('未检测到 mkvextract 核心');
    const selected = (task.trackOptions ?? []).filter((track) => track.selected && track.outputPath);
    const allOutputPaths = selected.flatMap((track) => {
      const output = track.outputPath!;
      return output.toLowerCase().endsWith('.idx') ? [output, `${output.slice(0, -4)}.sub`] : [output];
    });
    const previouslyExisting = new Set<string>();
    for (const outputPath of allOutputPaths) {
      try {
        await stat(outputPath);
        previouslyExisting.add(outputPath);
      } catch { /* output does not exist */ }
    }
    if (previouslyExisting.size && !task.parameters.overwrite) {
      throw new Error('一项或多项轨道输出已存在；如需替换，请开启“允许覆盖”');
    }
    let completed = false;
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(tools.mkvextract!, buildMkvextractArgs(task), {
          windowsHide: true,
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        const job: ActiveJob = { child, cancelled: false };
        this.activeJobs.set(task.id, job);
        let output = '';
        const consume = (chunk: Buffer) => {
          output = `${output}${chunk.toString('utf8')}`.slice(-64 * 1024);
          const matches = [...output.matchAll(/Progress:\s*(\d+)%/gi)];
          const latest = matches.at(-1);
          if (latest) emit({ taskId: task.id, type: 'progress', progress: Number(latest[1]) });
        };
        child.stdout.on('data', consume);
        child.stderr.on('data', consume);
        child.once('error', reject);
        child.once('close', (code) => {
          if (job.cancelled) return reject(new Error('任务已取消'));
          if (code === 0) return resolve();
          reject(new Error(humanError(output, `mkvextract 退出码 ${code ?? 'unknown'}`)));
        });
      });
      if (task.parameters.preserveTimestamp) {
        const sourceStat = await stat(task.sources[0]);
        await Promise.all(allOutputPaths.map((outputPath) => utimes(outputPath, sourceStat.atime, sourceStat.mtime).catch(() => undefined)));
      }
      completed = true;
      emit({ taskId: task.id, type: 'complete', status: 'completed', progress: 100 });
    } finally {
      if (!completed) {
        await Promise.all(allOutputPaths
          .filter((outputPath) => !previouslyExisting.has(outputPath))
          .map((outputPath) => rm(outputPath, { force: true }).catch(() => undefined)));
      }
    }
  }
}
