import { describe, expect, it } from 'vitest';
import { parseChapterXml, parseMkvIdentification } from './mkvInspection';

describe('parseMkvIdentification', () => {
  it('normalizes tracks, flags, attachments and chapters', () => {
    const result = parseMkvIdentification({
      container: { recognized: true, supported: true, type: 'Matroska', properties: { container_type: 17, title: 'Demo', duration: 3_000_000_000 } },
      tracks: [
        { id: 0, type: 'video', codec: 'AVC/H.264', properties: { codec_id: 'V_MPEG4/ISO/AVC', language: 'und', default_track: true, pixel_dimensions: '1920x1080' } },
        { id: 1, type: 'audio', codec: 'AAC', properties: { codec_id: 'A_AAC', language: 'jpn', language_ietf: 'ja', track_name: 'Main', audio_channels: 2, audio_sampling_frequency: 48000 } },
        { id: 2, type: 'subtitles', codec: 'SubRip/SRT', properties: { codec_id: 'S_TEXT/UTF8', language: 'chi', forced_track: true } },
      ],
      attachments: [{ id: 3, file_name: 'font.ttf', content_type: 'font/ttf', size: 1234 }],
      chapters: [{ num_entries: 4 }, { num_entries: 2 }],
    }, 'C:\\video.mkv');

    expect(result.containerType).toBe('Matroska');
    expect(result.title).toBe('Demo');
    expect(result.tracks).toHaveLength(3);
    expect(result.tracks[0]).toMatchObject({ id: 0, type: 'video', defaultTrack: true, enabledTrack: true, pixelDimensions: '1920x1080' });
    expect(result.tracks[1]).toMatchObject({ language: 'jpn', languageIetf: 'ja', name: 'Main', audioChannels: 2 });
    expect(result.tracks[2]).toMatchObject({ type: 'subtitles', forcedTrack: true });
    expect(result.attachments[0]).toMatchObject({ fileName: 'font.ttf', size: 1234 });
    expect(result.chapterEntries).toBe(6);
  });

  it('rejects unsupported input', () => {
    expect(() => parseMkvIdentification({ container: { recognized: false } }, 'bad.bin')).toThrow('无法识别');
  });

  it('parses nested, multi-language chapter XML without evaluating entities', () => {
    const editions = parseChapterXml(`<?xml version="1.0"?><Chapters><EditionEntry><EditionUID>99</EditionUID><EditionFlagDefault>1</EditionFlagDefault><ChapterAtom><ChapterUID>7</ChapterUID><ChapterTimeStart>00:00:01.250000000</ChapterTimeStart><ChapterDisplay><ChapterString>开场</ChapterString><ChapterLanguage>chi</ChapterLanguage><ChapLanguageIETF>zh-Hans</ChapLanguageIETF></ChapterDisplay><ChapterDisplay><ChapterString>Opening</ChapterString><ChapterLanguage>eng</ChapterLanguage></ChapterDisplay><ChapterAtom><ChapterTimeStart>00:00:02.000000000</ChapterTimeStart><ChapterFlagEnabled>0</ChapterFlagEnabled><ChapterDisplay><ChapterString>子章节</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></ChapterAtom></EditionEntry></Chapters>`);
    expect(editions).toHaveLength(1);
    expect(editions[0]).toMatchObject({ uid: '99', defaultEdition: true });
    expect(editions[0].chapters[0].displays).toHaveLength(2);
    expect(editions[0].chapters[0].displays[0]).toMatchObject({ title: '开场', languageIetf: 'zh-Hans' });
    expect(editions[0].chapters[0].children[0]).toMatchObject({ enabled: false, start: '00:00:02.000000000' });
  });
});
