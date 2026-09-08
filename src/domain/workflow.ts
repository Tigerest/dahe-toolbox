import { isMkvToolTask, selectedTrackCount } from './mkv';
import { filenameOf, refreshTaskOutput } from './taskFactory';
import type { FeatureId, MediaTask, TaskParameters, TaskStatus } from './types';

export type TaskFilter = 'all' | TaskStatus;

export function parametersForPreset(feature: FeatureId, preset: TaskParameters, previous?: TaskParameters): TaskParameters {
  const next = { ...preset };
  if (previous && ['lossless-trim', 'gif-image'].includes(feature)) {
    next.trimStart = previous.trimStart;
    next.trimEnd = next.outputFormat === 'jpg' ? '' : previous.trimEnd;
    if (feature === 'gif-image') next.resolution = previous.resolution;
  }
  return next;
}

export function filterTasks(tasks: MediaTask[], filter: TaskFilter, query: string): MediaTask[] {
  const search = query.trim().toLocaleLowerCase();
  return tasks.filter((task) => (filter === 'all' || task.status === filter)
    && [task.featureName, task.presetName, ...task.sources, task.outputPath, task.error ?? ''].join(' ').toLocaleLowerCase().includes(search));
}

export function editRestriction(tasks: MediaTask[], submittedIds: Set<string>): string | undefined {
  if (tasks.some((task) => task.status === 'running' || submittedIds.has(task.id))) return '任务已提交到执行队列，结束后可修改；也可复制为新任务。';
  if (tasks.some((task) => task.status === 'completed')) return '已完成任务保留执行时的参数。点击“重置并编辑”可继续调整后重新导出。';
  if (new Set(tasks.map((task) => task.featureId)).size > 1) return '已选择不同功能的任务，请选择同一功能后批量编辑。';
  return undefined;
}

export function retryTask(task: MediaTask): MediaTask {
  return ['failed', 'cancelled', 'paused'].includes(task.status)
    ? { ...task, status: 'queued', progress: 0, speed: undefined, etaSeconds: undefined, error: undefined }
    : task;
}

export function resetCompletedTasks(tasks: MediaTask[], ids: Set<string>, submittedIds: Set<string>, occupiedPaths: string[] = []): MediaTask[] {
  const candidates = tasks.filter((task) => ids.has(task.id) && task.status === 'completed' && !submittedIds.has(task.id))
    .map((task) => ({ ...task, status: 'queued' as const, progress: 0, speed: undefined, etaSeconds: undefined, error: undefined,
      previousOutputs: [...new Set([...(task.previousOutputs ?? []), ...outputPaths(task)])], parameters: { ...task.parameters, overwrite: false } }));
  // Reserve against the completed outputs too, so resetting keeps the earlier exports.
  const updated = new Map(reserveTaskOutputs(candidates, tasks, occupiedPaths).map((task) => [task.id, task]));
  return tasks.map((task) => updated.get(task.id) ?? task);
}

const pathKey = (value: string) => value.replaceAll('/', '\\').toLocaleLowerCase();

export function outputPaths(task: MediaTask): string[] {
  if (task.engine !== 'mkvextract') return [task.outputPath];
  return (task.trackOptions ?? []).filter((track) => track.selected && track.outputPath).flatMap((track) => {
    const target = track.outputPath!;
    return /\.idx$/i.test(target) ? [target, target.replace(/\.idx$/i, '.sub')] : [target];
  });
}

function withSuffix(filePath: string, suffix: string): string {
  const dot = filePath.lastIndexOf('.');
  return dot > Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
    ? `${filePath.slice(0, dot)}${suffix}${filePath.slice(dot)}` : `${filePath}${suffix}`;
}

/** Reserve against queue outputs and inputs. Disk collisions remain protected by the engine. */
export function reserveTaskOutputs(candidates: MediaTask[], existing: MediaTask[], occupiedPaths: string[] = []): MediaTask[] {
  const reserved = new Set([...occupiedPaths, ...existing.flatMap(outputPaths), ...[...existing, ...candidates].flatMap((task) => [...task.sources, ...(task.previousOutputs ?? [])])].map(pathKey));
  return candidates.map((original) => {
    let task = structuredClone(original);
    let index = 1;
    while (outputPaths(task).some((target) => reserved.has(pathKey(target)))) {
      const suffix = `_${++index}`;
      if (task.engine === 'mkvextract') {
        task.trackOptions = original.trackOptions?.map((track) => ({ ...track, outputPath: track.outputPath ? withSuffix(track.outputPath, suffix) : undefined }));
        task.outputPath = task.trackOptions?.find((track) => track.selected)?.outputPath ?? task.outputPath;
      } else {
        task = { ...task, ...refreshTaskOutput(original, { ...original.parameters, outputSuffix: `${original.parameters.outputSuffix}${suffix}` }) };
      }
    }
    outputPaths(task).forEach((target) => reserved.add(pathKey(target)));
    return task;
  });
}

export function relocateTask(task: MediaTask, directory: string): MediaTask {
  const separator = directory.includes('\\') ? '\\' : '/';
  const move = (target: string) => `${directory.replace(/[\\/]$/, '')}${separator}${filenameOf(target)}`;
  return { ...task, outputDirectory: directory, outputPath: move(task.outputPath),
    trackOptions: task.trackOptions?.map((track) => ({ ...track, outputPath: track.outputPath ? move(track.outputPath) : undefined })) };
}

function timeSeconds(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const match = value.match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : NaN;
}

export function taskIssue(task: MediaTask, queue: MediaTask[], workspace: MediaTask[] = queue): string | undefined {
  if (isMkvToolTask(task)) {
    if (task.inspectionStatus === 'loading') return '正在读取媒体信息，请稍候。';
    if (task.inspectionStatus !== 'ready') return task.inspectionError || '媒体信息尚未就绪，请重新读取。';
    if (!selectedTrackCount(task)) return '至少选择一条需要输出的轨道。';
  } else {
    if (task.parameters.subtitleMode === 'burn') return '当前版本尚未支持字幕烧录，请选择保留软字幕或不输出字幕。';
    if (task.parameters.videoCodec === 'copy' && task.parameters.deinterlace) return '反交错需要重新编码视频，请选择视频编码器。';
    if (task.parameters.audioCodec === 'copy' && task.parameters.audioNormalize) return '响度标准化需要重新编码音频，请选择音频编码器。';
    const start = timeSeconds(task.parameters.trimStart);
    const end = timeSeconds(task.parameters.trimEnd);
    if (Number.isNaN(start) || Number.isNaN(end)) return '剪辑时间格式无效，请使用 00:01:30.500。';
    if (end !== undefined && end <= (start ?? 0)) return '剪辑终点必须晚于起点。';
    if (task.featureId === 'video-merge' && task.sources.length < 2) return '视频合并至少需要两个输入文件。';
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(task.parameters.outputSuffix)) return '文件名后缀不能包含路径分隔符或非法字符。';
  }
  const outputs = outputPaths(task).map(pathKey);
  const inputs = new Set(workspace.flatMap((item) => item.sources).map(pathKey));
  if (outputs.some((target) => inputs.has(target))) return '输出路径与源文件相同，请更改后缀或输出目录。';
  const historicalOutputs = new Set(workspace.flatMap((item) => item.previousOutputs ?? []).map(pathKey));
  if (outputs.some((target) => historicalOutputs.has(target))) return '输出路径与之前的导出结果相同，请更改文件名后缀或输出目录。';
  if (new Set(outputs).size !== outputs.length || queue.some((item) => item.id !== task.id && outputPaths(item).some((target) => outputs.includes(pathKey(target))))) {
    return '队列中存在同名输出，请更改后缀或输出目录。';
  }
  return undefined;
}
