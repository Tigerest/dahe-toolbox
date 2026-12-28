import type { FeatureDefinition, MediaTask, PresetDefinition, TaskParameters } from '../../shared/types';
import { fileNameOf } from '../../shared/paths';
import { getFeature, getPreset } from '../domain/features';
import { editRestriction, filterTasks } from '../domain/queue';
import { createIssueChecker } from '../domain/taskIssue';
import type { WorkspaceState } from './types';

/** Pure views of the workspace shared by actions and components. */

export function currentFeature(state: WorkspaceState): FeatureDefinition {
  return getFeature(state.featureId);
}

export function currentPreset(state: WorkspaceState): PresetDefinition {
  return getPreset(currentFeature(state), state.presetByFeature[state.featureId]);
}

export function draftParameters(state: WorkspaceState): TaskParameters {
  return state.draftsByFeature[state.featureId] ?? currentPreset(state).parameters;
}

export function selectedTasks(state: WorkspaceState): MediaTask[] {
  return state.tasks.filter((task) => state.selectedIds.has(task.id));
}

export function visibleTasks(state: WorkspaceState): MediaTask[] {
  return filterTasks(state.tasks, state.filter, state.query);
}

/** Submitted or running: its parameters are frozen and only cancelling is possible. */
export function isLocked(state: WorkspaceState, task: MediaTask): boolean {
  return task.status === 'running' || state.submittedIds.has(task.id);
}

export function isEditable(state: WorkspaceState, task: MediaTask): boolean {
  return !editRestriction([task], state.submittedIds);
}

/** What the parameter panel edits: the selected tasks, or the draft for new ones. */
export interface PanelTarget {
  task?: MediaTask;
  tasks: MediaTask[];
  feature: FeatureDefinition;
  preset: PresetDefinition;
  parameters: TaskParameters;
  restriction?: string;
}

export function panelTarget(state: WorkspaceState): PanelTarget {
  const tasks = selectedTasks(state);
  const task = tasks[0];
  if (!task) {
    return { tasks, feature: currentFeature(state), preset: currentPreset(state), parameters: draftParameters(state) };
  }
  const feature = getFeature(task.featureId);
  return {
    task,
    tasks,
    feature,
    preset: getPreset(feature, task.presetId),
    parameters: task.parameters,
    restriction: editRestriction(tasks, state.submittedIds),
  };
}

/** Why the candidates cannot start now, or undefined when they can. */
export function startBlocker(state: WorkspaceState, candidates: MediaTask[]): string | undefined {
  if (!state.desktop) return '请在桌面应用中执行媒体处理。';
  if (!state.hydrated || state.engineCheck === 'pending') return '正在加载工作区并检测处理核心…';
  if (state.submittedIds.size || state.tasks.some((task) => task.status === 'running')) return '队列正在运行，请等待本轮结束。';
  if (!candidates.length) return '没有等待中的任务；失败或取消的任务可以重新排队。';
  if (candidates.some((task) => state.importingIds.has(task.id))) return '正在添加轨道或片段，读取完成后即可开始。';
  const ready = new Set<string>(state.engines.filter((engine) => engine.state === 'ready').map((engine) => engine.name));
  const missing = candidates.find((task) => !ready.has(task.engine));
  if (missing) return `缺少 ${missing.engine} 核心，请打开右上角“核心检测”查看。`;
  if (candidates.some((task) => task.engine === 'ffmpeg') && state.capabilities?.state !== 'ready') return 'FFmpeg 能力检测尚未就绪，请查看核心检测。';
  const issueOf = createIssueChecker(candidates, state.tasks);
  for (const task of candidates) {
    const issue = issueOf(task);
    if (issue) return `${fileNameOf(task.sources[0])}：${issue}`;
  }
  return undefined;
}
