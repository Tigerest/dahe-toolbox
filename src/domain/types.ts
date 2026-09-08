export type FeatureId =
  | 'video-transcode'
  | 'lossless-trim'
  | 'video-merge'
  | 'audio-tools'
  | 'subtitle-watermark'
  | 'mkv-workshop'
  | 'track-extract'
  | 'gif-image';

export type TaskEngine = 'ffmpeg' | 'mkvmerge' | 'mkvextract';
export type TaskStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type GroupMode = 'one-per-input' | 'all-inputs-one-task';
export type MediaTrackType = 'video' | 'audio' | 'subtitles' | 'buttons' | 'unknown';

export interface MediaTrackInfo {
  id: number;
  type: MediaTrackType;
  codec: string;
  codecId: string;
  language: string;
  languageIetf?: string;
  name: string;
  defaultTrack: boolean;
  forcedTrack: boolean;
  enabledTrack: boolean;
  pixelDimensions?: string;
  displayDimensions?: string;
  audioChannels?: number;
  audioSamplingFrequency?: number;
}

export interface MediaAttachmentInfo {
  id: number;
  uid?: string;
  fileName: string;
  contentType: string;
  size: number;
  description?: string;
}

export interface MkvChapterDisplay {
  key: string;
  title: string;
  language: string;
  languageIetf?: string;
  country?: string;
}

export interface MkvChapterAtom {
  key: string;
  uid?: string;
  start: string;
  end?: string;
  hidden: boolean;
  enabled: boolean;
  displays: MkvChapterDisplay[];
  children: MkvChapterAtom[];
}

export interface MkvChapterEdition {
  key: string;
  sourceIndex: number;
  uid?: string;
  defaultEdition: boolean;
  hidden: boolean;
  ordered: boolean;
  chapters: MkvChapterAtom[];
}

export interface MediaSourceInfo {
  sourcePath: string;
  containerType: string;
  title?: string;
  durationNanoseconds?: number;
  dateLocal?: string;
  tracks: MediaTrackInfo[];
  attachments: MediaAttachmentInfo[];
  chapterEntries: number;
  chapterEditions: MkvChapterEdition[];
}

export interface MkvTrackOption extends MediaTrackInfo {
  key: string;
  sourceIndex: number;
  selected: boolean;
  outputPath?: string;
}

export interface MkvAttachmentOption extends MediaAttachmentInfo {
  key: string;
  sourceIndex: number;
  selected: boolean;
  isNew: boolean;
  externalPath?: string;
  replacementPath?: string;
  originalFileName: string;
  originalContentType: string;
  originalDescription: string;
}

export interface TaskParameters {
  outputFormat: string;
  outputSuffix: string;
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

export interface PresetDefinition {
  id: string;
  name: string;
  description: string;
  compatibility: string;
  parameters: TaskParameters;
}

export interface FeatureDefinition {
  id: FeatureId;
  name: string;
  shortName: string;
  description: string;
  engine: TaskEngine;
  groupMode: GroupMode;
  accepts: 'video' | 'audio' | 'video-audio' | 'media-subtitle' | 'any-media';
  presets: PresetDefinition[];
}

export interface MediaTask {
  id: string;
  featureId: FeatureId;
  featureName: string;
  presetId: string;
  presetName: string;
  engine: TaskEngine;
  sources: string[];
  outputPath: string;
  outputDirectory: string;
  previousOutputs?: string[];
  parameters: TaskParameters;
  status: TaskStatus;
  progress: number;
  speed?: string;
  etaSeconds?: number;
  createdAt: string;
  error?: string;
  inspectionStatus?: 'idle' | 'loading' | 'ready' | 'error';
  inspectionError?: string;
  sourceInfo?: MediaSourceInfo[];
  trackOptions?: MkvTrackOption[];
  attachmentOptions?: MkvAttachmentOption[];
  chapterEditions?: MkvChapterEdition[];
}

export interface PersistedTaskState {
  version: 1;
  tasks: MediaTask[];
  selectedFeatureId: FeatureId | null;
  selectedPresetByFeature: Partial<Record<FeatureId, string>>;
  draftsByFeature: Partial<Record<FeatureId, TaskParameters>>;
  outputDirectory: string;
}
