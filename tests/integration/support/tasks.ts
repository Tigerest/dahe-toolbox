import path from 'node:path';
import { inspectMedia } from '../../../electron/mkv/identification';
import type { FeatureId, MediaTask, TaskParameters } from '../../../shared/types';
import { getFeature } from '../../../src/domain/features';
import { withExtractionOutput } from '../../../src/domain/queue';
import { createAttachmentOptions, createChapterEditions, createTrackOptions } from '../../../src/domain/resources';
import { createTasks } from '../../../src/domain/tasks';
import { ENGINES } from './engines';

let createdTasks = 0;

/**
 * Creates the task the app creates when files are added with this preset and some settings
 * are changed. Every task writes to a folder of its own, next to the first input.
 */
export function createTask(featureId: FeatureId, presetId: string, inputPaths: string[], changes: Partial<TaskParameters> = {}): MediaTask {
  const feature = getFeature(featureId);
  const preset = feature.presets.find((candidate) => candidate.id === presetId);
  if (!preset) throw new Error(`Feature ${featureId} has no preset ${presetId}`);
  return createTasks({
    feature,
    preset,
    inputPaths,
    parameters: { ...preset.parameters, ...changes },
    outputDirectory: path.join(path.dirname(inputPaths[0]), `output-${++createdTasks}`),
  })[0];
}

/** Fills in tracks, attachments and chapters the way the app does before an MKV task can start. */
export async function withSourceInfo(task: MediaTask): Promise<MediaTask> {
  const sourceInfo = await Promise.all(task.sources.map((source) => inspectMedia(ENGINES, source)));
  return withExtractionOutput({
    ...task,
    inspectionStatus: 'ready',
    sourceInfo,
    trackOptions: createTrackOptions(task, sourceInfo),
    attachmentOptions: createAttachmentOptions(sourceInfo),
    chapterEditions: createChapterEditions(sourceInfo),
  });
}

export const createMuxTask = (inputPaths: string[], changes?: Partial<TaskParameters>): Promise<MediaTask> => (
  withSourceInfo(createTask('mkv-workshop', 'mkv-mux', inputPaths, changes))
);

/** Makes FFmpeg read its input at playback speed, so that a short clip gives a task that runs for a known time. */
export const AT_PLAYBACK_SPEED: Partial<TaskParameters> = { customInputArgs: '-re', subtitleMode: 'disable' };
