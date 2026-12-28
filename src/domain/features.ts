import {
  ENGINE_BY_FEATURE,
  type FeatureDefinition,
  type FeatureId,
  type PresetDefinition,
  type TaskParameters,
} from '../../shared/types';

export const DEFAULT_PARAMETERS: TaskParameters = {
  outputFormat: 'mp4',
  outputSuffix: '_converted',
  overwrite: false,
  preserveTimestamp: true,
  hardwareDecode: 'auto',
  trimStart: '',
  trimEnd: '',
  videoCodec: 'libx264',
  rateControl: 'CRF',
  quality: 23,
  videoBitrate: '',
  encoderPreset: 'medium',
  resolution: 'source',
  framerate: 'source',
  pixelFormat: 'yuv420p',
  audioCodec: 'aac',
  audioBitrate: '192k',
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

const withDefaults = (changes: Partial<TaskParameters>): TaskParameters => ({
  ...DEFAULT_PARAMETERS,
  ...changes,
});

export const FEATURES: FeatureDefinition[] = [
  {
    id: 'video-transcode',
    name: '视频转码与压缩',
    shortName: '转码压缩',
    description: '转换格式、压缩体积并调整视频与音频编码。',
    engine: ENGINE_BY_FEATURE['video-transcode'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'h264-balanced',
        name: '通用 H.264',
        description: '兼容性优先的 MP4，适合日常播放与分享。',
        compatibility: '绝大多数电脑、电视、手机与网页',
        parameters: withDefaults({}),
      },
      {
        id: 'h265-quality',
        name: 'H.265 高质量',
        description: '更高压缩效率，适合保存高清内容。',
        compatibility: '较新的播放器与设备',
        parameters: withDefaults({ videoCodec: 'libx265', quality: 24, encoderPreset: 'slow', pixelFormat: 'yuv420p10le' }),
      },
      {
        id: 'stream-copy',
        name: '快速重新封装',
        description: '复制原始音视频流，只更换容器，不损失画质。',
        compatibility: '取决于源编码与目标容器',
        parameters: withDefaults({ outputFormat: 'mkv', videoCodec: 'copy', audioCodec: 'copy', subtitleMode: 'copy' }),
      },
    ],
  },
  {
    id: 'lossless-trim',
    name: '无损剪切',
    shortName: '无损剪切',
    description: '按时间快速截取片段，尽量避免重新编码。',
    engine: ENGINE_BY_FEATURE['lossless-trim'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'trim-copy',
        name: '关键帧快速剪切',
        description: '速度极快且无画质损失，切点可能贴近关键帧。',
        compatibility: '适合粗剪和快速分段',
        parameters: withDefaults({ outputFormat: 'mkv', outputSuffix: '_clip', videoCodec: 'copy', audioCodec: 'copy' }),
      },
      {
        id: 'trim-accurate',
        name: '精确剪切',
        description: '重新编码以获得更精确的起止位置。',
        compatibility: '适合需要准确到帧的片段',
        parameters: withDefaults({ outputSuffix: '_clip' }),
      },
    ],
  },
  {
    id: 'video-merge',
    name: '视频合并',
    shortName: '视频合并',
    description: '将本次拖入的多个文件按顺序组成一个任务。',
    engine: ENGINE_BY_FEATURE['video-merge'],
    groupMode: 'all-inputs-one-task',
    presets: [
      {
        id: 'merge-copy',
        name: '同规格无损合并',
        description: '要求各文件编码参数一致，处理速度快。',
        compatibility: '相同编码、分辨率、帧率和音频参数',
        parameters: withDefaults({ outputFormat: 'mkv', outputSuffix: '_merged', videoCodec: 'copy', audioCodec: 'copy' }),
      },
    ],
  },
  {
    id: 'audio-tools',
    name: '音频转换与提取',
    shortName: '音频工具',
    description: '提取音轨、转换格式、调整采样率与声道。',
    engine: ENGINE_BY_FEATURE['audio-tools'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'audio-flac',
        name: '无损 FLAC',
        description: '以无损格式保存音频，体积通常小于 WAV；不会恢复源文件已损失的音质。',
        compatibility: '音乐保存与后续处理',
        parameters: withDefaults({ outputFormat: 'flac', outputSuffix: '', videoCodec: 'disable', audioCodec: 'flac', audioBitrate: '', subtitleMode: 'disable' }),
      },
      {
        id: 'audio-mp3',
        name: '通用 MP3',
        description: '兼容性好，适合随身播放与分享。',
        compatibility: '几乎所有音频设备',
        parameters: withDefaults({ outputFormat: 'mp3', outputSuffix: '', videoCodec: 'disable', audioCodec: 'libmp3lame', audioBitrate: '192k', subtitleMode: 'disable' }),
      },
      {
        id: 'audio-mka',
        name: '全部音轨 MKA',
        description: '将所有音轨按原始编码保存到一个 MKA 文件中，可在播放器里切换。',
        compatibility: '支持 Matroska 音频的播放器',
        parameters: withDefaults({ outputFormat: 'mka', outputSuffix: '_audio', videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'disable' }),
      },
    ],
  },
  {
    id: 'subtitle-watermark',
    name: '字幕封装',
    shortName: '字幕封装',
    description: '保留媒体中已有的软字幕轨道并转换封装。',
    engine: ENGINE_BY_FEATURE['subtitle-watermark'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'subtitle-copy',
        name: '保留软字幕',
        description: '字幕作为独立轨道保存，可在播放器中开关。',
        compatibility: 'MKV 对字幕格式的兼容性最好',
        parameters: withDefaults({ outputFormat: 'mkv', outputSuffix: '_sub', videoCodec: 'copy', audioCodec: 'copy', subtitleMode: 'copy' }),
      },
    ],
  },
  {
    id: 'mkv-workshop',
    name: 'MKV 封装与轨道',
    shortName: 'MKV 工坊',
    description: '读取现有轨道，并选择、命名和设置标记后重新封装。',
    engine: ENGINE_BY_FEATURE['mkv-workshop'],
    groupMode: 'all-inputs-one-task',
    presets: [
      {
        id: 'mkv-mux',
        name: '可配置多轨封装',
        description: '使用内置 MKVToolNix 组合轨道，可逐轨设置语言、名称、默认与强制标记。',
        compatibility: 'Matroska 播放器；保留所选轨道原始编码',
        parameters: withDefaults({ outputFormat: 'mkv', outputSuffix: '_muxed', videoCodec: 'copy', audioCodec: 'copy', subtitleMode: 'copy' }),
      },
    ],
  },
  {
    id: 'track-extract',
    name: '轨道提取',
    shortName: '轨道提取',
    description: '预览 MKV 内已有轨道，选择后无损提取为独立文件。',
    engine: ENGINE_BY_FEATURE['track-extract'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'extract-audio-all',
        name: '提取全部音轨',
        description: '读取后默认勾选全部音频轨，也可逐条增减；每条轨道输出为独立原始流文件。',
        compatibility: '按原始音频编码生成 AAC、FLAC、AC3、Opus 等文件',
        parameters: withDefaults({ outputFormat: 'mka', outputSuffix: '_tracks', videoCodec: 'disable', audioCodec: 'copy', subtitleMode: 'disable' }),
      },
      {
        id: 'extract-subtitle-all',
        name: '提取全部字幕轨',
        description: '读取后默认勾选全部字幕轨，也可逐条增减；每条字幕单独输出。',
        compatibility: '按原始字幕编码生成 SRT、ASS、SUP、VobSub 等文件',
        parameters: withDefaults({ outputFormat: 'mks', outputSuffix: '_tracks', videoCodec: 'disable', audioCodec: 'disable', subtitleMode: 'copy' }),
      },
    ],
  },
  {
    id: 'gif-image',
    name: 'GIF 与图片',
    shortName: 'GIF 图片',
    description: '生成 GIF 动图，或从指定时间点导出一张 JPEG 截图。',
    engine: ENGINE_BY_FEATURE['gif-image'],
    groupMode: 'one-per-input',
    presets: [
      {
        id: 'gif-balanced',
        name: '高质量 GIF',
        description: '生成尺寸适中、播放流畅的循环 GIF。',
        compatibility: '网页、聊天与演示文档',
        parameters: withDefaults({ outputFormat: 'gif', outputSuffix: '', videoCodec: 'gif', audioCodec: 'disable', subtitleMode: 'disable', resolution: '720:-2', framerate: '15' }),
      },
      {
        id: 'thumbnail-jpg',
        name: '视频截图',
        description: '从指定时间点输出一张 JPEG 图片。',
        compatibility: '通用图片格式',
        parameters: withDefaults({ outputFormat: 'jpg', outputSuffix: '_shot', videoCodec: 'mjpeg', audioCodec: 'disable', subtitleMode: 'disable' }),
      },
    ],
  },
];

const FEATURE_BY_ID = Object.fromEntries(FEATURES.map((feature) => [feature.id, feature])) as Record<FeatureId, FeatureDefinition>;

export function isFeatureId(value: unknown): value is FeatureId {
  return typeof value === 'string' && Object.hasOwn(FEATURE_BY_ID, value);
}

export function getFeature(id: FeatureId): FeatureDefinition {
  return FEATURE_BY_ID[id];
}

/** Unknown ids, such as a preset removed by an update, fall back to the feature's first preset. */
export function getPreset(feature: FeatureDefinition, id: string | undefined): PresetDefinition {
  return feature.presets.find((preset) => preset.id === id) ?? feature.presets[0];
}

export function defaultPresets(): Record<FeatureId, string> {
  return Object.fromEntries(FEATURES.map((feature) => [feature.id, feature.presets[0].id])) as Record<FeatureId, string>;
}
