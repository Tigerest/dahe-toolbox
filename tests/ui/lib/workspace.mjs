import path from 'node:path';

/** Builders for the workspace file that the app loads when it starts. */

const COPY_PARAMETERS = {
  outputFormat: 'mkv',
  outputSuffix: '_edited',
  overwrite: false,
  preserveTimestamp: true,
  hardwareDecode: 'off',
  trimStart: '',
  trimEnd: '',
  videoCodec: 'copy',
  rateControl: 'CRF',
  quality: 23,
  videoBitrate: '',
  encoderPreset: 'medium',
  resolution: 'source',
  framerate: 'source',
  pixelFormat: 'source',
  audioCodec: 'copy',
  audioBitrate: '',
  sampleRate: 'source',
  channelLayout: 'source',
  subtitleMode: 'copy',
  deinterlace: false,
  audioNormalize: false,
  customInputArgs: '',
  customVideoArgs: '',
  customAudioArgs: '',
  customOutputArgs: '',
};

const KINDS = {
  transcode: { featureId: 'video-transcode', featureName: '视频转码与压缩', presetId: 'stream-copy', presetName: '快速重新封装', engine: 'ffmpeg' },
  merge: { featureId: 'video-merge', featureName: '视频合并', presetId: 'merge-copy', presetName: '同规格无损合并', engine: 'ffmpeg' },
  audio: { featureId: 'audio-tools', featureName: '音频转换与提取', presetId: 'audio-flac', presetName: '无损 FLAC', engine: 'ffmpeg' },
  mkv: { featureId: 'mkv-workshop', featureName: 'MKV 封装与轨道', presetId: 'mkv-mux', presetName: '可配置多轨封装', engine: 'mkvmerge' },
};

/** A task that writes `<id>.mkv` beside its first source. MKV tasks are inspected when the app starts. */
export function createTask(kind, id, sources, { parameters, ...overrides } = {}) {
  const outputDirectory = path.dirname(sources[0]);
  return {
    ...KINDS[kind],
    id,
    sources,
    outputPath: path.join(outputDirectory, `${id}.mkv`),
    outputDirectory,
    parameters: { ...COPY_PARAMETERS, outputSuffix: `_${id}`, ...parameters },
    status: 'queued',
    progress: 0,
    createdAt: '2026-08-24T00:00:00.000Z',
    ...(kind === 'mkv' && { inspectionStatus: 'loading' }),
    ...overrides,
  };
}

export function createWorkspace(tasks = [], { featureId = 'video-transcode', outputDirectory = '' } = {}) {
  return {
    version: 1,
    tasks,
    selectedFeatureId: featureId,
    selectedPresetByFeature: {},
    draftsByFeature: {},
    outputDirectory,
  };
}
