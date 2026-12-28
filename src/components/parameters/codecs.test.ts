import { describe, expect, it } from 'vitest';
import { AUDIO_TOOL_FORMATS, audioToolCodecPatch, audioToolFormatPatch } from './codecs';

describe('audio tool format and codec', () => {
  it('chooses the only codec a format can hold, and the format back from the codec', () => {
    for (const format of AUDIO_TOOL_FORMATS) {
      const { audioCodec } = audioToolFormatPatch(format);
      expect(audioToolCodecPatch(audioCodec!).outputFormat).toBe(format);
    }
  });

  it('puts every codec without a format of its own into MKA', () => {
    expect(audioToolCodecPatch('aac').outputFormat).toBe('mka');
    expect(audioToolCodecPatch('libopus').outputFormat).toBe('mka');
  });

  it('turns loudness normalisation off when a format is stream copied', () => {
    expect(audioToolFormatPatch('mka')).toMatchObject({ audioCodec: 'copy', audioNormalize: false });
    expect(audioToolFormatPatch('mp3')).not.toHaveProperty('audioNormalize');
  });

  it('never writes picture or subtitles', () => {
    expect(audioToolFormatPatch('flac')).toMatchObject({ videoCodec: 'disable', subtitleMode: 'disable' });
    expect(audioToolCodecPatch('flac')).toMatchObject({ videoCodec: 'disable', subtitleMode: 'disable' });
  });
});
