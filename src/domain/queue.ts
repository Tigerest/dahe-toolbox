import { appendToBaseName, fileNameOf, joinPath, pathKey, withCompanionFiles } from '../../shared/paths';
import type { FeatureId, MediaTask, PresetDefinition, TaskParameters, TaskStatus } from '../../shared/types';
import { createTrackOptions } from './resources';
import { withParameters } from './tasks';

export type TaskFilter = 'all' | TaskStatus;

export const STATUS_LABELS: Record<TaskStatus, string> = {
  queued: '等待中',
  running: '处理中',
  paused: '已暂停',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
};

const RETRYABLE: ReadonlySet<TaskStatus> = new Set<TaskStatus>(['failed', 'cancelled', 'paused']);

export function isRetryable(task: MediaTask): boolean {
  return RETRYABLE.has(task.status);
}

export function countByStatus(tasks: MediaTask[]): Record<TaskStatus, number> {
  const counts: Record<TaskStatus, number> = { queued: 0, running: 0, paused: 0, completed: 0, failed: 0, cancelled: 0 };
  for (const task of tasks) counts[task.status] += 1;
  return counts;
}

export function filterTasks(tasks: MediaTask[], filter: TaskFilter, query: string): MediaTask[] {
  const search = query.trim().toLocaleLowerCase();
  if (filter === 'all' && !search) return tasks;
  return tasks.filter((task) => (filter === 'all' || task.status === filter)
    && [task.featureName, task.presetName, ...task.sources, task.outputPath, task.error ?? ''].join(' ').toLocaleLowerCase().includes(search));
}

/** Why the given tasks cannot be edited together, or undefined when they can. */
export function editRestriction(tasks: MediaTask[], submittedIds: ReadonlySet<string>): string | undefined {
  if (tasks.some((task) => task.status === 'running' || submittedIds.has(task.id))) return '任务已提交到执行队列，结束后可修改；也可复制为新任务。';
  if (tasks.some((task) => task.status === 'completed')) return '已完成任务保留执行时的参数。点击“重置并编辑”可继续调整后重新导出。';
  if (new Set(tasks.map((task) => task.featureId)).size > 1) return '已选择不同功能的任务，请选择同一功能后批量编辑。';
  return undefined;
}

const FRESH_RUN = { status: 'queued', progress: 0, speed: undefined, etaSeconds: undefined, error: undefined } as const;

export function retryTask(task: MediaTask): MediaTask {
  return isRetryable(task) ? { ...task, ...FRESH_RUN } : task;
}

export function duplicateTask(task: MediaTask, id: string, createdAt: string): MediaTask {
  return { ...structuredClone(task), ...FRESH_RUN, id, createdAt };
}

// Output names

/** Every file the task will write. */
export function outputPaths(task: MediaTask): string[] {
  if (task.engine !== 'mkvextract') return [task.outputPath];
  return (task.trackOptions ?? []).flatMap((track) => (track.selected && track.outputPath ? withCompanionFiles(track.outputPath) : []));
}

/** An extraction task is represented by the first file it writes. */
export function withExtractionOutput(task: MediaTask): MediaTask {
  const first = task.engine === 'mkvextract' ? task.trackOptions?.find((track) => track.selected)?.outputPath : undefined;
  return first ? { ...task, outputPath: first } : task;
}

function renamed(task: MediaTask, suffix: string): MediaTask {
  if (task.engine !== 'mkvextract') {
    return withParameters(task, { ...task.parameters, outputSuffix: `${task.parameters.outputSuffix}${suffix}` });
  }
  return withExtractionOutput({
    ...task,
    trackOptions: task.trackOptions?.map((track) => ({ ...track, outputPath: track.outputPath && appendToBaseName(track.outputPath, suffix) })),
  });
}

/**
 * Numbers output names so candidates never collide with each other, with other
 * tasks, or with any input. Files already on disk are the engine's concern,
 * unless the caller passes them as `occupiedPaths`.
 */
export function reserveTaskOutputs(candidates: MediaTask[], existing: MediaTask[], occupiedPaths: string[] = []): MediaTask[] {
  const reserved = new Set([
    ...occupiedPaths,
    ...existing.flatMap(outputPaths),
    ...[...existing, ...candidates].flatMap((task) => [...task.sources, ...(task.previousOutputs ?? [])]),
  ].map(pathKey));
  return candidates.map((original) => {
    let task = structuredClone(original);
    for (let index = 2; outputPaths(task).some((target) => reserved.has(pathKey(target))); index++) {
      task = renamed(original, `_${index}`);
    }
    outputPaths(task).forEach((target) => reserved.add(pathKey(target)));
    return task;
  });
}

/** Changes the matching tasks and gives each a free output name among all the others. */
export function updateReserved(tasks: MediaTask[], matches: (task: MediaTask) => boolean, change: (task: MediaTask) => MediaTask): MediaTask[] {
  const others = tasks.filter((task) => !matches(task));
  const updated = new Map(reserveTaskOutputs(tasks.filter(matches).map(change), others).map((task) => [task.id, task]));
  return tasks.map((task) => updated.get(task.id) ?? task);
}

/** Reopens completed tasks. Their earlier results stay on disk, so the next export needs new names. */
export function resetCompletedTasks(tasks: MediaTask[], ids: ReadonlySet<string>, submittedIds: ReadonlySet<string>, occupiedPaths: string[] = []): MediaTask[] {
  const candidates = tasks
    .filter((task) => ids.has(task.id) && task.status === 'completed' && !submittedIds.has(task.id))
    .map((task) => ({
      ...task,
      ...FRESH_RUN,
      previousOutputs: [...new Set([...(task.previousOutputs ?? []), ...outputPaths(task)])],
      parameters: { ...task.parameters, overwrite: false },
    }));
  const updated = new Map(reserveTaskOutputs(candidates, tasks, occupiedPaths).map((task) => [task.id, task]));
  return tasks.map((task) => updated.get(task.id) ?? task);
}

export function relocateTask(task: MediaTask, directory: string): MediaTask {
  const separator = directory.includes('\\') ? '\\' : '/';
  const move = (target: string) => joinPath(directory, fileNameOf(target), separator);
  return {
    ...task,
    outputDirectory: directory,
    outputPath: move(task.outputPath),
    trackOptions: task.trackOptions?.map((track) => ({ ...track, outputPath: track.outputPath && move(track.outputPath) })),
  };
}

// Presets

/** Preset values, keeping the time range and picture size the user already chose for a clip or image. */
export function parametersForPreset(feature: FeatureId, preset: TaskParameters, previous?: TaskParameters): TaskParameters {
  const next = { ...preset };
  if (previous && (feature === 'lossless-trim' || feature === 'gif-image')) {
    next.trimStart = previous.trimStart;
    next.trimEnd = next.outputFormat === 'jpg' ? '' : previous.trimEnd;
    if (feature === 'gif-image') next.resolution = previous.resolution;
  }
  return next;
}

/** A re-exported task keeps its numbered suffix, or a preset could point it back at an earlier result. */
function protectPreviousOutputs(task: MediaTask, parameters: TaskParameters): TaskParameters {
  return task.previousOutputs?.length
    ? { ...parameters, outputSuffix: task.parameters.outputSuffix, overwrite: false }
    : parameters;
}

export function applyPreset(task: MediaTask, preset: PresetDefinition): MediaTask {
  const parameters = protectPreviousOutputs(task, parametersForPreset(task.featureId, preset.parameters, task.parameters));
  const updated = { ...withParameters(task, parameters), presetId: preset.id, presetName: preset.name };
  if (task.engine !== 'mkvextract' || !task.sourceInfo) return updated;
  const checkedPaths = new Map(task.previousOutputs?.length ? task.trackOptions?.map((track) => [track.key, track.outputPath]) : []);
  return withExtractionOutput({
    ...updated,
    trackOptions: createTrackOptions(updated, task.sourceInfo).map((track) => ({ ...track, outputPath: checkedPaths.get(track.key) ?? track.outputPath })),
  });
}

export function restorePreset(task: MediaTask, preset: PresetDefinition): MediaTask {
  return withParameters(task, protectPreviousOutputs(task, preset.parameters));
}
