import type { DesktopApi } from '../../../shared/ipc';
import type { MediaSourceInfo, MediaTask } from '../../../shared/types';
import { reserveTaskOutputs, withExtractionOutput } from '../../domain/queue';
import { createAttachmentOptions, createChapterEditions, createTrackOptions } from '../../domain/resources';
import { isMkvTask } from '../../domain/tasks';
import { isLocked } from '../selectors';
import { errorMessage, findTask, idsOf, type ActionContext } from './context';

export function needsInspection(task: MediaTask): boolean {
  return isMkvTask(task) && task.inspectionStatus !== 'ready';
}

/** Reads every source, or throws the first failure. */
export async function readSources(
  desktop: DesktopApi,
  sources: string[],
  failureText: (error: string, source: string) => string,
): Promise<MediaSourceInfo[]> {
  const results = await Promise.all(sources.map((source) => desktop.inspectMedia(source)));
  return results.map((result, index) => {
    if (!result.ok) throw new Error(failureText(result.error, sources[index]));
    return result.info;
  });
}

function withResources(task: MediaTask, sourceInfo: MediaSourceInfo[]): MediaTask {
  return withExtractionOutput({
    ...task,
    sourceInfo,
    trackOptions: createTrackOptions(task, sourceInfo),
    attachmentOptions: createAttachmentOptions(sourceInfo),
    chapterEditions: createChapterEditions(sourceInfo),
    inspectionStatus: 'ready',
    inspectionError: undefined,
  });
}

export function createInspector({ store, desktop, requests }: Pick<ActionContext, 'store' | 'desktop' | 'requests'>): ActionContext['inspectTasks'] {
  const inspect = async ({ id, sources }: MediaTask, isCurrent: () => boolean) => {
    const settle = (change: (task: MediaTask, others: MediaTask[]) => MediaTask) => {
      const state = store.getState();
      const task = findTask(state, id);
      if (!task || !isCurrent() || isLocked(state, task)) return;
      const settled = change(task, state.tasks.filter((item) => item !== task));
      store.setState({ tasks: state.tasks.map((item) => (item === task ? settled : item)) });
    };

    try {
      if (!desktop) throw new Error('桌面桥接尚未就绪');
      const sourceInfo = await readSources(desktop, sources, (error) => error);
      settle((task, others) => reserveTaskOutputs([withResources(task, sourceInfo)], others)[0]);
    } catch (error) {
      settle((task) => ({ ...task, inspectionStatus: 'error', inspectionError: errorMessage(error) }));
    }
  };

  return async (candidates) => {
    const targets = candidates.filter(isMkvTask);
    if (!targets.length) return;
    const ids = idsOf(targets);
    const pending = targets.map((task) => ({ task, isCurrent: requests.inspections.begin(task.id) }));
    store.setState(({ tasks }) => ({
      tasks: tasks.map((task) => (ids.has(task.id) ? { ...task, inspectionStatus: 'loading', inspectionError: undefined } : task)),
    }));
    await Promise.all(pending.map(({ task, isCurrent }) => inspect(task, isCurrent)));
  };
}
