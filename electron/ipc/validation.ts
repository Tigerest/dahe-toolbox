import { LIMITS } from '../../shared/limits';
import { ENGINE_BY_FEATURE, type ExecutionTask, type FeatureId, type TaskParameters } from '../../shared/types';
import { areChapterEditions } from './chapterValidation';
import {
  isAbsolutePath,
  isBoolean,
  isFiniteNumber,
  isIntegerWithin,
  isListOf,
  isOneOf,
  isOptional,
  isRecord,
  isText,
} from './predicates';

const MAX_TASK_ID_LENGTH = 200;
const MAX_ITEM_KEY_LENGTH = 300;
const MAX_ENGINE_ITEM_ID = 100_000;
const MAX_LANGUAGE_LENGTH = 40;
const MAX_CONTENT_TYPE_LENGTH = 200;
const MAX_CHECKED_PATHS = 2000;
const MAX_PATH_LENGTH = 8192;
/** New attachments come from a file of their own instead of one of the sources. */
const NO_SOURCE = -1;

/** One check per parameter: a parameter added to the type does not compile until it has one. */
const PARAMETER_CHECKS: { [Field in keyof TaskParameters]: (value: unknown) => value is TaskParameters[Field] } = {
  outputFormat: isText,
  outputSuffix: isText,
  overwrite: isBoolean,
  preserveTimestamp: isBoolean,
  hardwareDecode: isOneOf('auto', 'off'),
  trimStart: isText,
  trimEnd: isText,
  videoCodec: isText,
  rateControl: isOneOf('CRF', 'CQP', 'CBR', 'VBR', 'auto'),
  quality: isFiniteNumber,
  videoBitrate: isText,
  encoderPreset: isText,
  resolution: isText,
  framerate: isText,
  pixelFormat: isText,
  audioCodec: isText,
  audioBitrate: isText,
  sampleRate: isText,
  channelLayout: isText,
  subtitleMode: isOneOf('copy', 'burn', 'disable'),
  deinterlace: isBoolean,
  audioNormalize: isBoolean,
  customInputArgs: isText,
  customVideoArgs: isText,
  customAudioArgs: isText,
  customOutputArgs: isText,
};

function areParameters(value: unknown): value is TaskParameters {
  return isRecord(value) && Object.entries(PARAMETER_CHECKS).every(([field, isValid]) => isValid(value[field]));
}

const isTrackType = isOneOf('video', 'audio', 'subtitles', 'buttons', 'unknown');

function isTrack(value: unknown, sourceCount: number): boolean {
  return isRecord(value)
    && isText(value.key, MAX_ITEM_KEY_LENGTH)
    && isIntegerWithin(value.sourceIndex, 0, sourceCount - 1)
    && isIntegerWithin(value.id, 0, MAX_ENGINE_ITEM_ID)
    && isTrackType(value.type)
    && isBoolean(value.selected)
    && isBoolean(value.defaultTrack)
    && isBoolean(value.forcedTrack)
    && isText(value.language, MAX_LANGUAGE_LENGTH)
    && isOptional(value.languageIetf, isText)
    && isText(value.name, LIMITS.trackNameLength)
    && isOptional(value.outputPath, isAbsolutePath);
}

function hasAttachmentOrigin(attachment: Record<string, unknown>, sourceCount: number): boolean {
  return attachment.isNew
    ? attachment.sourceIndex === NO_SOURCE && isAbsolutePath(attachment.externalPath)
    : isIntegerWithin(attachment.sourceIndex, 0, sourceCount - 1) && isIntegerWithin(attachment.id, 0, MAX_ENGINE_ITEM_ID);
}

function isAttachment(value: unknown, sourceCount: number): boolean {
  return isRecord(value)
    && isText(value.key, MAX_ITEM_KEY_LENGTH)
    && isBoolean(value.selected)
    && isBoolean(value.isNew)
    && hasAttachmentOrigin(value, sourceCount)
    && isText(value.fileName, LIMITS.attachmentNameLength)
    && isText(value.contentType, MAX_CONTENT_TYPE_LENGTH)
    && isOptional(value.description, (description) => isText(description, LIMITS.attachmentDescriptionLength))
    && isFiniteNumber(value.size)
    && value.size >= 0
    && isOptional(value.replacementPath, isAbsolutePath)
    && isText(value.originalFileName)
    && isText(value.originalContentType)
    && isText(value.originalDescription);
}

function isFeatureId(value: unknown): value is FeatureId {
  return typeof value === 'string' && Object.hasOwn(ENGINE_BY_FEATURE, value);
}

/** Decides whether a task from the renderer may reach the engines. Everything the command builders read is checked here. */
export function isExecutionTask(value: unknown): value is ExecutionTask {
  if (!isRecord(value) || !isListOf(value.sources, LIMITS.sourcesPerTask, isAbsolutePath)) return false;
  const sourceCount = value.sources.length;
  return sourceCount > 0
    && isText(value.id, MAX_TASK_ID_LENGTH)
    && isFeatureId(value.featureId)
    && value.engine === ENGINE_BY_FEATURE[value.featureId]
    && isAbsolutePath(value.outputPath)
    && isText(value.outputDirectory)
    && isOptional(value.previousOutputs, (outputs) => isListOf(outputs, LIMITS.previousOutputs, isAbsolutePath))
    && areParameters(value.parameters)
    && isOptional(value.trackOptions, (tracks) => isListOf(tracks, LIMITS.tracksPerTask, (track) => isTrack(track, sourceCount)))
    && isOptional(value.attachmentOptions, (attachments) => isListOf(attachments, LIMITS.attachmentsPerTask, (attachment) => isAttachment(attachment, sourceCount)))
    && isOptional(value.chapterEditions, (editions) => areChapterEditions(editions, sourceCount));
}

export function isPathList(value: unknown): value is string[] {
  return isListOf(value, MAX_CHECKED_PATHS, (item) => isText(item, MAX_PATH_LENGTH) && isAbsolutePath(item));
}
