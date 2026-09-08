import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const artifactRoot = path.resolve(process.argv[2] || '.artifacts/v12-ui-fixture');
const profile = path.resolve(process.argv[3] || '.artifacts/ui-profile-v12');
const ffmpeg = path.resolve('resources/engines/ffmpeg/ffmpeg.exe');
const mkvmerge = path.resolve('resources/engines/mkvtoolnix/mkvmerge.exe');
const base = path.join(artifactRoot, 'base.mkv');
const source = path.join(artifactRoot, 'resource-demo.mkv');
const subtitle = path.join(artifactRoot, 'subtitle.srt');
const font = path.join(artifactRoot, 'DemoFont.ttf');
const note = path.join(artifactRoot, 'readme.txt');
const chapters = path.join(artifactRoot, 'chapters.xml');

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk.toString('utf8')}`.slice(-32 * 1024); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(stderr || `${command} 退出码 ${code}`)));
  });
}

await mkdir(artifactRoot, { recursive: true });
await mkdir(profile, { recursive: true });
await writeFile(subtitle, '1\n00:00:00,500 --> 00:00:04,000\n大河工具箱 UI 测试字幕\n', 'utf8');
await writeFile(font, 'UI FIXTURE FONT CONTENT', 'utf8');
await writeFile(note, 'UI fixture attachment', 'utf8');
await writeFile(chapters, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">\n<Chapters><EditionEntry><EditionFlagDefault>1</EditionFlagDefault><ChapterAtom><ChapterTimeStart>00:00:00.000</ChapterTimeStart><ChapterTimeEnd>00:00:04.000</ChapterTimeEnd><ChapterDisplay><ChapterString>序章</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay><ChapterDisplay><ChapterString>Prologue</ChapterString><ChapterLanguage>eng</ChapterLanguage></ChapterDisplay><ChapterAtom><ChapterTimeStart>00:00:01.000</ChapterTimeStart><ChapterTimeEnd>00:00:02.000</ChapterTimeEnd><ChapterDisplay><ChapterString>嵌套章节</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></ChapterAtom><ChapterAtom><ChapterTimeStart>00:00:04.000</ChapterTimeStart><ChapterDisplay><ChapterString>正片</ChapterString><ChapterLanguage>chi</ChapterLanguage></ChapterDisplay></ChapterAtom></EditionEntry></Chapters>`, 'utf8');

await run(ffmpeg, [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=24',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
  '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
  '-f', 'srt', '-i', subtitle,
  '-t', '8', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-c:s', 'srt',
  '-metadata:s:a:0', 'language=jpn', '-metadata:s:a:0', 'title=日语主音轨',
  '-metadata:s:a:1', 'language=eng', '-metadata:s:a:1', 'title=English Commentary',
  '-metadata:s:s:0', 'language=chi', '-metadata:s:s:0', 'title=简体中文字幕',
  base,
]);
await run(mkvmerge, [
  '--ui-language', 'en', '--output', source, '--chapters', chapters,
  '--attachment-name', 'DemoFont.ttf', '--attachment-description', '演示字体', '--attachment-mime-type', 'font/ttf', '--attach-file', font,
  '--attachment-name', 'readme.txt', '--attachment-description', '说明文件', '--attachment-mime-type', 'text/plain', '--attach-file', note,
  base,
]);

const parameters = {
  outputFormat: 'mkv', outputSuffix: '_edited', overwrite: true, preserveTimestamp: true,
  hardwareDecode: 'off', trimStart: '', trimEnd: '', videoCodec: 'copy', rateControl: 'CRF',
  quality: 23, videoBitrate: '', encoderPreset: 'medium', resolution: 'source', framerate: 'source',
  pixelFormat: 'source', audioCodec: 'copy', audioBitrate: '', sampleRate: 'source', channelLayout: 'source',
  subtitleMode: 'copy', deinterlace: false, audioNormalize: false,
  customInputArgs: '', customVideoArgs: '', customAudioArgs: '', customOutputArgs: '',
};
const outputPath = path.join(artifactRoot, 'resource-demo_edited.mkv');
const state = {
  version: 1,
  tasks: [{
    id: 'v12-resource-task', featureId: 'mkv-workshop', featureName: 'MKV 封装与轨道', presetId: 'mkv-mux', presetName: '可配置多轨封装',
    engine: 'mkvmerge', sources: [source], outputPath, outputDirectory: artifactRoot, parameters,
    status: 'queued', progress: 0, createdAt: new Date('2026-08-24T00:00:00.000Z').toISOString(), inspectionStatus: 'loading',
  }],
  selectedFeatureId: 'mkv-workshop', selectedPresetByFeature: { 'mkv-workshop': 'mkv-mux' }, draftsByFeature: {}, outputDirectory: artifactRoot,
};
await writeFile(path.join(profile, 'task-state.v1.json'), JSON.stringify(state), 'utf8');
console.log(JSON.stringify({ artifactRoot, profile, source, outputPath }, null, 2));
