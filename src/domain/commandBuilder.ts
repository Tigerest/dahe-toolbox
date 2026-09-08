import type { MediaTask } from './types';

function quote(value: string): string {
  if (!/[\s"&|<>^]/.test(value)) return value;
  return `"${value.replaceAll('"', '\\"')}"`;
}

function appendRaw(parts: string[], raw: string): void {
  if (raw.trim()) parts.push(raw.trim());
}

function timestampSeconds(value: string): number | null {
  const match = value.trim().match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

function appendTrimEnd(parts: string[], start: string, end: string): void {
  if (!end) return;
  if (!start) {
    parts.push('-to', quote(end));
    return;
  }
  const startSeconds = timestampSeconds(start);
  const endSeconds = timestampSeconds(end);
  if (startSeconds != null && endSeconds != null && endSeconds > startSeconds) {
    parts.push('-t', String(Number((endSeconds - startSeconds).toFixed(6))));
  } else {
    parts.push('-t', '<检查剪辑时间>');
  }
}

function appendRateControl(parts: string[], codec: string, mode: string, quality: number, bitrate: string): void {
  const value = String(Math.max(0, Math.min(63, quality)));
  if (codec.endsWith('_nvenc')) {
    if (mode === 'CBR' && bitrate) parts.push('-rc:v', 'cbr', '-b:v', bitrate);
    else if (mode === 'VBR' && bitrate) parts.push('-rc:v', 'vbr', '-cq:v', value, '-b:v', bitrate);
    else parts.push('-rc:v', 'vbr', '-cq:v', value);
    return;
  }
  if (codec.endsWith('_qsv')) {
    if (bitrate) parts.push('-b:v', bitrate);
    else parts.push('-global_quality:v', value);
    return;
  }
  if (codec.endsWith('_amf')) {
    if (bitrate) parts.push('-b:v', bitrate);
    else parts.push('-qp_i', value, '-qp_p', value);
    return;
  }
  if ((mode === 'CBR' || mode === 'VBR') && bitrate) parts.push('-b:v', bitrate);
  else if (mode === 'CQP') parts.push('-qp', value);
  else if (mode === 'CRF') parts.push('-crf', value);
}

export function buildCommandPreview(task: MediaTask): string {
  if (task.engine === 'mkvmerge') {
    const parts = ['mkvmerge', '--ui-language', 'en', '--output', quote(task.outputPath)];
    if (task.chapterEditions?.length) parts.push('--chapters', quote('<运行时生成的章节 XML>'));
    for (const attachment of (task.attachmentOptions ?? []).filter((item) => item.selected && (item.isNew || item.replacementPath))) {
      const attachmentPath = attachment.isNew ? attachment.externalPath : attachment.replacementPath;
      if (!attachmentPath) continue;
      parts.push('--attachment-name', quote(attachment.fileName));
      parts.push('--attachment-description', quote(attachment.description ?? ''));
      parts.push('--attachment-mime-type', quote(attachment.contentType || 'application/octet-stream'));
      parts.push('--attach-file', quote(attachmentPath));
    }
    const selectors = {
      video: ['--video-tracks', '--no-video'],
      audio: ['--audio-tracks', '--no-audio'],
      subtitles: ['--subtitle-tracks', '--no-subtitles'],
      buttons: ['--button-tracks', '--no-buttons'],
    } as const;
    task.sources.forEach((source, sourceIndex) => {
      const configured = (task.trackOptions ?? []).filter((track) => track.sourceIndex === sourceIndex);
      for (const [type, selector] of Object.entries(selectors)) {
        const tracks = configured.filter((track) => track.type === type);
        if (!tracks.length) continue;
        const selected = tracks.filter((track) => track.selected);
        if (selected.length) parts.push(selector[0], selected.map((track) => track.id).join(','));
        else parts.push(selector[1]);
      }
      for (const track of configured.filter((item) => item.selected)) {
        parts.push('--language', quote(`${track.id}:${track.language || 'und'}`));
        parts.push('--track-name', quote(`${track.id}:${track.name}`));
        parts.push('--default-track-flag', `${track.id}:${track.defaultTrack ? '1' : '0'}`);
        parts.push('--forced-display-flag', `${track.id}:${track.forcedTrack ? '1' : '0'}`);
      }
      const sourceAttachments = (task.attachmentOptions ?? []).filter((attachment) => !attachment.isNew && attachment.sourceIndex === sourceIndex);
      if (sourceAttachments.length) {
        const selectedAttachments = sourceAttachments.filter((attachment) => attachment.selected && !attachment.replacementPath);
        if (selectedAttachments.length) parts.push('--attachments', selectedAttachments.map((attachment) => attachment.id).join(','));
        else parts.push('--no-attachments');
      }
      if (task.chapterEditions !== undefined) parts.push('--no-chapters');
      parts.push(quote(source));
    });
    return parts.join(' ');
  }

  if (task.engine === 'mkvextract') {
    const selected = (task.trackOptions ?? []).filter((track) => track.selected && track.outputPath);
    return [
      'mkvextract', quote(task.sources[0]), 'tracks',
      ...(selected.length ? selected.map((track) => quote(`${track.id}:${track.outputPath}`)) : ['<请先选择轨道>']),
    ].join(' ');
  }

  const p = task.parameters;
  const parts = ['ffmpeg', '-hide_banner', p.overwrite ? '-y' : '-n'];
  if (p.hardwareDecode === 'auto' && p.videoCodec !== 'disable') parts.push('-hwaccel', 'auto');
  if (p.trimStart) parts.push('-ss', quote(p.trimStart));
  appendRaw(parts, p.customInputArgs);

  if (task.featureId === 'video-merge' && task.sources.length > 1) {
    parts.push('-f', 'concat', '-safe', '0', '-i', quote('<自动生成的合并列表>'));
  } else {
    for (const source of task.sources) parts.push('-i', quote(source));
  }
  appendTrimEnd(parts, p.trimStart, p.trimEnd);
  if (task.featureId === 'audio-tools') {
    parts.push('-map', p.outputFormat === 'mka' ? '0:a' : '0:a:0');
  } else if (task.featureId === 'gif-image') {
    parts.push('-map', '0:V:0');
  } else if (task.featureId === 'mkv-workshop') {
    task.sources.forEach((_source, index) => parts.push('-map', `${index}:v?`, '-map', `-${index}:v:disp:attached_pic?`, '-map', `${index}:a?`, '-map', `${index}:s?`));
  } else {
    parts.push('-map', '0:v?', '-map', '-0:v:disp:attached_pic?', '-map', '0:a?', '-map', '0:s?');
  }

  if (p.videoCodec === 'disable' || task.featureId === 'audio-tools') parts.push('-vn');
  else if (p.videoCodec === 'copy') parts.push('-c:v', 'copy');
  else {
    parts.push('-c:v', p.videoCodec);
    appendRateControl(parts, p.videoCodec, p.rateControl, p.quality, p.videoBitrate);
    if ((p.videoCodec === 'libx264' || p.videoCodec === 'libx265') && p.encoderPreset) parts.push('-preset', p.encoderPreset);
    if (p.pixelFormat && p.pixelFormat !== 'source') parts.push('-pix_fmt', p.pixelFormat);
    if (p.framerate && p.framerate !== 'source') parts.push('-r', p.framerate);
    const filters = [p.deinterlace ? 'yadif' : '', p.resolution && p.resolution !== 'source' ? `scale=${p.resolution}` : ''].filter(Boolean);
    if (p.subtitleMode === 'burn') filters.push('<选择字幕轨道>');
    if (filters.length) parts.push('-vf', quote(filters.join(',')));
    appendRaw(parts, p.customVideoArgs);
  }

  if (p.audioCodec === 'disable' || task.featureId === 'gif-image') parts.push('-an');
  else if (p.audioCodec === 'copy') parts.push('-c:a', 'copy');
  else {
    parts.push('-c:a', p.audioCodec);
    if (p.audioBitrate) parts.push('-b:a', p.audioBitrate);
    if (p.sampleRate && p.sampleRate !== 'source') parts.push('-ar', p.sampleRate);
    if (p.channelLayout && p.channelLayout !== 'source') parts.push('-ac', p.channelLayout);
    if (p.audioNormalize) parts.push('-af', quote('loudnorm=I=-16:LRA=11:TP=-1.5'));
    appendRaw(parts, p.customAudioArgs);
  }

  if (p.subtitleMode === 'disable' || ['audio-tools', 'gif-image'].includes(task.featureId)) parts.push('-sn');
  else if (p.subtitleMode === 'copy') parts.push('-c:s', p.outputFormat === 'mp4' || p.outputFormat === 'mov' ? 'mov_text' : 'copy');
  if (p.outputFormat === 'jpg' || p.outputFormat === 'jpeg') parts.push('-frames:v', '1', '-update', '1');
  if (p.outputFormat === 'gif') parts.push('-loop', '0');
  appendRaw(parts, p.customOutputArgs);
  parts.push(quote(task.outputPath));
  return parts.join(' ');
}
