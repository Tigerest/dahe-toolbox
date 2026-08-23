import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const profile = path.resolve(process.argv[2] || '.artifacts/ui-profile-v11');
const source = path.resolve(process.argv[3] || '.artifacts/ui-multitrack.mkv');
const outputDirectory = path.dirname(source);
const outputPath = path.join(outputDirectory, `${path.parse(source).name}_muxed.mkv`);

const parameters = {
  outputFormat: 'mkv', outputSuffix: '_muxed', overwrite: false, preserveTimestamp: true,
  hardwareDecode: 'auto', trimStart: '', trimEnd: '', videoCodec: 'copy', rateControl: 'CRF',
  quality: 23, videoBitrate: '', encoderPreset: 'medium', resolution: 'source', framerate: 'source',
  pixelFormat: 'yuv420p', audioCodec: 'copy', audioBitrate: '192k', sampleRate: 'source',
  channelLayout: 'source', subtitleMode: 'copy', deinterlace: false, audioNormalize: false,
  customInputArgs: '', customVideoArgs: '', customAudioArgs: '', customOutputArgs: '',
};

const state = {
  version: 1,
  tasks: [{
    id: 'ui-mkv-v11', featureId: 'mkv-workshop', featureName: 'MKV 封装与轨道',
    presetId: 'mkv-mux', presetName: '可配置多轨封装', engine: 'mkvmerge', sources: [source],
    outputPath, outputDirectory, parameters, status: 'queued', progress: 0,
    createdAt: new Date('2026-08-24T00:00:00.000Z').toISOString(), inspectionStatus: 'loading',
  }, {
    id: 'ui-extract-v11', featureId: 'track-extract', featureName: '轨道提取',
    presetId: 'extract-audio-all', presetName: '提取全部音轨', engine: 'mkvextract', sources: [source],
    outputPath: path.join(outputDirectory, `${path.parse(source).name}_tracks.mka`), outputDirectory,
    parameters: { ...parameters, outputFormat: 'mka', outputSuffix: '_tracks', videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'disable' },
    status: 'queued', progress: 0, createdAt: new Date('2026-08-24T00:00:01.000Z').toISOString(), inspectionStatus: 'loading',
  }],
  selectedFeatureId: 'mkv-workshop',
  selectedPresetByFeature: { 'mkv-workshop': 'mkv-mux' },
  draftsByFeature: {},
  outputDirectory,
};

await mkdir(profile, { recursive: true });
await writeFile(path.join(profile, 'task-state.v1.json'), JSON.stringify(state), 'utf8');
console.log(JSON.stringify({ profile, source, outputPath }, null, 2));
