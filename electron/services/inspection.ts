import { availableParallelism } from 'node:os';
import type { IpcContract } from '../../shared/ipc';
import { inspectMedia } from '../mkv/identification';
import { createLimiter } from '../process/limit';
import type { Engines } from './engines';
import { fileProblem } from './files';

/** Every inspection starts two processes, which mostly wait for the disk. */
const PARALLEL_INSPECTIONS = Math.min(12, Math.max(4, availableParallelism()));

type InspectionResult = IpcContract['media:inspect']['result'];

/** Reads tracks, attachments and chapters. A large import queues here instead of starting one process per file at once. */
export function createInspector(
  engines: Pick<Engines, 'pathOf'>,
  inspect: typeof inspectMedia = inspectMedia,
  parallelInspections = PARALLEL_INSPECTIONS,
): (sourcePath: string) => Promise<InspectionResult> {
  const limit = createLimiter(parallelInspections);
  return async (sourcePath) => {
    const problem = await fileProblem(sourcePath, { notAFile: '识别目标不是文件', unreadable: '媒体文件不存在或无法读取' });
    if (problem) return { ok: false, error: problem };
    const [mkvmerge, mkvextract] = await Promise.all([engines.pathOf('mkvmerge'), engines.pathOf('mkvextract')]);
    if (!mkvmerge) return { ok: false, error: '未检测到可用的 mkvmerge 核心' };
    if (!mkvextract) return { ok: false, error: '未检测到可用的 mkvextract 核心，无法安全读取章节' };
    try {
      return { ok: true, info: await limit(() => inspect({ mkvmerge, mkvextract }, sourcePath)) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}
