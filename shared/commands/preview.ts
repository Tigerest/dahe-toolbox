import type { ExecutionTask } from '../types';
import { formatCommand } from './arguments';
import { buildFfmpegArgs, usesConcatList } from './ffmpeg';
import { buildMkvextractArgs, buildMkvmergeArgs } from './mkvtoolnix';

function commandArgs(task: ExecutionTask): string[] {
  if (task.engine === 'mkvmerge') return buildMkvmergeArgs(task, '<运行时生成的章节 XML>');
  if (task.engine === 'mkvextract') return buildMkvextractArgs(task);
  return buildFfmpegArgs(task, { concatListPath: usesConcatList(task) ? '<自动生成的合并列表>' : undefined });
}

/** The command the queue will run, or the reason it cannot be built yet. */
export function describeCommand(task: ExecutionTask): string {
  try {
    return formatCommand(task.engine, commandArgs(task));
  } catch (error) {
    return `暂时无法生成命令：${error instanceof Error ? error.message : String(error)}`;
  }
}
