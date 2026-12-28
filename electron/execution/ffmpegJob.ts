import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildFfmpegArgs, usesConcatList } from '../../shared/commands/ffmpeg';
import { parseTrimRange, trimmedDuration } from '../../shared/time';
import type { ExecutionTask } from '../../shared/types';
import { runProcess } from '../process/runProcess';
import { withTemporaryDirectory } from '../process/temporaryDirectory';
import { assertSucceeded, unreadableSource } from './errors';
import type { Job } from './job';
import { continuesAfter, probeDurations } from './mediaDuration';
import { produceOutputs } from './outputs';
import { createFfmpegProgressReader } from './progress';

/** FFmpeg finishes the current packet and closes its files when it reads this on stdin. */
const QUIT_COMMAND = 'q\n';

function concatList(sources: string[]): string {
  return ['ffconcat version 1.0', ...sources.map((source) => `file '${source.replaceAll("'", "'\\''")}'`)].join('\n');
}

/** Writes the list file of a merge task and removes it when `use` is done. */
async function withConcatList(task: ExecutionTask, use: (concatListPath?: string) => Promise<void>): Promise<void> {
  if (!usesConcatList(task)) return use();
  return withTemporaryDirectory(async (directory) => {
    const listPath = path.join(directory, 'inputs.ffconcat');
    await writeFile(listPath, concatList(task.sources), 'utf8');
    await use(listPath);
  });
}

export const runFfmpegJob: Job = async (task, tools, { signal, reportProgress }) => {
  const { ffmpeg, ffprobe } = tools;
  const { sources, outputPath, parameters } = task;
  if (!ffmpeg) throw new Error('未检测到 FFmpeg 核心');
  await withConcatList(task, async (concatListPath) => {
    const args = buildFfmpegArgs(task, { concatListPath, reportProgress: true });
    await produceOutputs(task, { paths: [outputPath] }, async () => {
      const durations = await probeDurations(ffprobe, sources, signal);
      const unreadable = durations.indexOf(undefined);
      // FFmpeg skips list entries it cannot open and still ends with exit code 0, so the film would be too short.
      if (concatListPath && unreadable >= 0) throw unreadableSource(sources[unreadable]);
      const sourceDuration = durations.reduce<number>((sum, duration) => sum + (duration ?? 0), 0);
      const range = parseTrimRange(parameters);
      const outputDuration = trimmedDuration(sourceDuration, range);
      // Custom input options, such as a loop, can make the source longer than its files.
      const isLengthKnown = durations.every(Boolean) && !parameters.customInputArgs.trim();
      if (ffprobe && range.start && isLengthKnown && outputDuration === 0) {
        // FFmpeg would write an empty or unrelated clip and still report success. Only the last file can go on for longer:
        // in a merge every file begins where the stored length of the one before it ends.
        const startInLast = range.start - (sourceDuration - (durations.at(-1) ?? 0));
        if (!await continuesAfter(ffprobe, sources[sources.length - 1], startInLast, signal)) throw new Error('剪辑起点超出媒体时长，请检查开始时间。');
      }

      const result = await runProcess(ffmpeg, args, {
        signal,
        stopInput: QUIT_COMMAND,
        onStdout: createFfmpegProgressReader(outputDuration, reportProgress),
      });
      assertSucceeded(result, { program: 'FFmpeg', log: result.stderr, successCodes: [0] });
    });
  });
};
