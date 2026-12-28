import { parameterConflict } from '../../shared/commands/ffmpeg';
import { pathKey } from '../../shared/paths';
import { parseTrimRange } from '../../shared/time';
import type { MediaTask } from '../../shared/types';
import { outputPaths } from './queue';
import { selectedTrackCount } from './resources';
import { isMkvTask } from './tasks';

function settingsIssue(task: MediaTask): string | undefined {
  if (isMkvTask(task)) {
    if (task.inspectionStatus === 'loading') return '正在读取媒体信息，请稍候。';
    if (task.inspectionStatus !== 'ready') return task.inspectionError || '媒体信息尚未就绪，请重新读取。';
    return selectedTrackCount(task) ? undefined : '至少选择一条需要输出的轨道。';
  }
  const conflict = parameterConflict(task.parameters);
  if (conflict) return conflict;
  try {
    parseTrimRange(task.parameters);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (task.featureId === 'video-merge' && task.sources.length < 2) return '视频合并至少需要两个输入文件。';
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(task.parameters.outputSuffix)) return '文件名后缀不能包含路径分隔符或非法字符。';
  return undefined;
}

/**
 * Prepares a check for what would stop a task from running. `queue` holds the
 * tasks that would run together, `workspace` everything whose files must be
 * protected. The path indexes are built once, so checking a long queue stays linear.
 */
export function createIssueChecker(queue: MediaTask[], workspace: MediaTask[] = queue): (task: MediaTask) => string | undefined {
  const inputs = new Set(workspace.flatMap((item) => item.sources).map(pathKey));
  const earlierResults = new Set(workspace.flatMap((item) => item.previousOutputs ?? []).map(pathKey));
  const writers = new Map<string, Set<string>>();
  for (const item of queue) {
    for (const target of outputPaths(item).map(pathKey)) writers.set(target, (writers.get(target) ?? new Set()).add(item.id));
  }

  return (task) => {
    const issue = settingsIssue(task);
    if (issue) return issue;
    const outputs = outputPaths(task).map(pathKey);
    if (outputs.some((target) => inputs.has(target))) return '输出路径与源文件相同，请更改后缀或输出目录。';
    if (outputs.some((target) => earlierResults.has(target))) return '输出路径与之前的导出结果相同，请更改文件名后缀或输出目录。';
    const shared = outputs.some((target) => [...(writers.get(target) ?? [])].some((id) => id !== task.id));
    if (shared || new Set(outputs).size !== outputs.length) return '队列中存在同名输出，请更改后缀或输出目录。';
    return undefined;
  };
}

export function taskIssue(task: MediaTask, queue: MediaTask[], workspace: MediaTask[] = queue): string | undefined {
  return createIssueChecker(queue, workspace)(task);
}
