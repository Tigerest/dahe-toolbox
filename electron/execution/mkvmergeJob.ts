import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildMkvmergeArgs } from '../../shared/commands/mkvtoolnix';
import type { ExecutionTask } from '../../shared/types';
import { checkChapterFile, extractChapters, readChapterFile } from '../mkv/chapterExtraction';
import { parseChapterXml, serializeChapterXml } from '../mkv/chapterXml';
import { withTemporaryDirectory } from '../process/temporaryDirectory';
import { updateAttachmentMetadata } from './attachmentMetadata';
import type { Job } from './job';
import { runMkvTool } from './mkvtoolnix';
import { produceOutputs } from './outputs';
import type { ExecutionTools } from './tools';

/**
 * The chapter file of the source, if the user left the chapters as they were. It also holds what
 * the editor does not know, such as links to other segments, edition names and further languages.
 */
async function untouchedChapterFile(task: ExecutionTask, xml: string, directory: string, { mkvmerge, mkvextract }: ExecutionTools, signal: AbortSignal): Promise<string | undefined> {
  const [sourceIndex, ...others] = new Set(task.chapterEditions?.map((edition) => edition.sourceIndex));
  if (!mkvmerge || !mkvextract || others.length) return undefined;
  try {
    const chapterFilePath = await extractChapters(mkvextract, task.sources[sourceIndex], directory, signal);
    if (serializeChapterXml(parseChapterXml(await readChapterFile(chapterFilePath))) !== xml) return undefined;
    await checkChapterFile(mkvmerge, chapterFilePath, directory, signal);
    return chapterFilePath;
  } catch {
    // Not a Matroska file, or it has values that mkvmerge refuses and the editor replaces.
    return undefined;
  }
}

async function writeChapterFile(xml: string, directory: string): Promise<string> {
  const chapterFilePath = path.join(directory, 'chapters.xml');
  await writeFile(chapterFilePath, xml, 'utf8');
  return chapterFilePath;
}

async function withChapterFile(task: ExecutionTask, tools: ExecutionTools, signal: AbortSignal, use: (chapterFilePath?: string) => Promise<void>): Promise<void> {
  const { chapterEditions } = task;
  if (!chapterEditions?.length) return use();
  return withTemporaryDirectory(async (directory) => {
    const xml = serializeChapterXml(chapterEditions);
    await use(await untouchedChapterFile(task, xml, directory, tools, signal) ?? await writeChapterFile(xml, directory));
  });
}

export const runMkvmergeJob: Job = async (task, tools, context) => {
  const { mkvmerge } = tools;
  if (!mkvmerge) throw new Error('未检测到 mkvmerge 核心');
  await produceOutputs(task, { paths: [task.outputPath] }, async (locate) => {
    const located = { ...task, outputPath: locate(task.outputPath) };
    await withChapterFile(task, tools, context.signal, (chapterFilePath) => (
      runMkvTool('mkvmerge', mkvmerge, buildMkvmergeArgs(located, chapterFilePath), context)
    ));
    await updateAttachmentMetadata(located, tools, context);
  });
};
