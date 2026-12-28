import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { run } from './processes.mjs';

const SUBTITLE = '1\n00:00:00,500 --> 00:00:04,000\n大河工具箱 UI 测试字幕\n';

const display = (title, language) =>
  `<ChapterDisplay><ChapterString>${title}</ChapterString><ChapterLanguage>${language}</ChapterLanguage></ChapterDisplay>`;

const CHAPTERS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">
<Chapters>
  <EditionEntry>
    <EditionFlagDefault>1</EditionFlagDefault>
    <ChapterAtom>
      <ChapterTimeStart>00:00:00.000</ChapterTimeStart>
      <ChapterTimeEnd>00:00:04.000</ChapterTimeEnd>
      ${display('序章', 'chi')}
      ${display('Prologue', 'eng')}
      <ChapterAtom>
        <ChapterTimeStart>00:00:01.000</ChapterTimeStart>
        <ChapterTimeEnd>00:00:02.000</ChapterTimeEnd>
        ${display('嵌套章节', 'chi')}
      </ChapterAtom>
    </ChapterAtom>
    <ChapterAtom>
      <ChapterTimeStart>00:00:04.000</ChapterTimeStart>
      ${display('正片', 'chi')}
    </ChapterAtom>
  </EditionEntry>
</Chapters>`;

/** File names inside a folder made by `createMedia`. */
export const MEDIA = {
  /** 8 s of 480 × 270 video, a Japanese and an English audio track and one subtitle track. */
  video: 'base.mkv',
  /** The same tracks with two attachments and three chapters, one of them nested. */
  resources: 'resource-demo.mkv',
  subtitle: 'subtitle.srt',
};

export async function createMedia(directory, { ffmpeg, mkvmerge }) {
  await mkdir(directory, { recursive: true });
  const file = (name) => path.join(directory, name);
  await Promise.all([
    writeFile(file(MEDIA.subtitle), SUBTITLE),
    writeFile(file('chapters.xml'), CHAPTERS),
    writeFile(file('DemoFont.ttf'), 'UI FIXTURE FONT CONTENT'),
    writeFile(file('readme.txt'), 'UI fixture attachment'),
  ]);
  await run(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
    '-f', 'srt', '-i', file(MEDIA.subtitle),
    '-t', '8', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-c:s', 'srt',
    '-metadata:s:a:0', 'language=jpn', '-metadata:s:a:0', 'title=日语主音轨',
    '-metadata:s:a:1', 'language=eng', '-metadata:s:a:1', 'title=English Commentary',
    '-metadata:s:s:0', 'language=chi', '-metadata:s:s:0', 'title=简体中文字幕',
    file(MEDIA.video),
  ]);
  await run(mkvmerge, [
    '--ui-language', 'en', '--output', file(MEDIA.resources), '--chapters', file('chapters.xml'),
    '--attachment-name', 'DemoFont.ttf', '--attachment-description', '演示字体', '--attachment-mime-type', 'font/ttf', '--attach-file', file('DemoFont.ttf'),
    '--attachment-name', 'readme.txt', '--attachment-description', '说明文件', '--attachment-mime-type', 'text/plain', '--attach-file', file('readme.txt'),
    file(MEDIA.video),
  ]);
}
