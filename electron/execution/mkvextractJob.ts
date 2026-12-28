import { stat } from 'node:fs/promises';
import { buildMkvextractArgs } from '../../shared/commands/mkvtoolnix';
import { withCompanionFiles } from '../../shared/paths';
import type { ExecutionTask } from '../../shared/types';
import { unreadableSource } from './errors';
import type { Job } from './job';
import { runMkvTool } from './mkvtoolnix';
import { produceOutputs } from './outputs';

function extractedPaths(task: ExecutionTask): string[] {
  return (task.trackOptions ?? []).flatMap((track) => (track.selected && track.outputPath ? withCompanionFiles(track.outputPath) : []));
}

export const runMkvextractJob: Job = async (task, tools, context) => {
  const { mkvextract } = tools;
  if (!mkvextract) throw new Error('未检测到 mkvextract 核心');
  const [source] = task.sources;
  // mkvextract would take the path of a missing file for a mode name and complain about that.
  await stat(source).catch(() => { throw unreadableSource(source); });
  const plan = { paths: extractedPaths(task), existsMessage: '一项或多项轨道输出已存在；如需替换，请开启“允许覆盖”' };
  await produceOutputs(task, plan, () => runMkvTool('mkvextract', mkvextract, buildMkvextractArgs(task), context));
};
