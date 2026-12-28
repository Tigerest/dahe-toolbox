import type { TaskParameters } from '../../../shared/types';

/** Copied and dropped streams have no encoder, so encoder settings and filters do not apply to them. */
export function isEncoded(codec: string): boolean {
  return codec !== 'copy' && codec !== 'disable';
}

/** Each format of the audio tool holds exactly one codec, except MKA: it takes all the others and copies by default. */
const AUDIO_CODEC_BY_FORMAT: Record<string, string> = {
  flac: 'flac',
  mp3: 'libmp3lame',
  wav: 'pcm_s16le',
  mka: 'copy',
};

export const AUDIO_TOOL_FORMATS = Object.keys(AUDIO_CODEC_BY_FORMAT);

const AUDIO_ONLY = { videoCodec: 'disable', subtitleMode: 'disable' } as const;

export function audioToolCodecPatch(audioCodec: string): Partial<TaskParameters> {
  const outputFormat = AUDIO_TOOL_FORMATS.find((format) => AUDIO_CODEC_BY_FORMAT[format] === audioCodec) ?? 'mka';
  return { ...AUDIO_ONLY, audioCodec, outputFormat };
}

export function audioToolFormatPatch(outputFormat: string): Partial<TaskParameters> {
  const audioCodec = AUDIO_CODEC_BY_FORMAT[outputFormat];
  return { ...AUDIO_ONLY, audioCodec, outputFormat, ...(isEncoded(audioCodec) ? {} : { audioNormalize: false }) };
}
