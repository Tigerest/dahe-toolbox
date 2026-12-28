import type { ProcessResult } from '../process/runProcess';

const MAX_MESSAGE_LENGTH = 4000;
const MESSAGE_LINES = 4;

/** `[libx264 @ 000001f2] ` in front of a message from a part of FFmpeg. */
const COMPONENT_PREFIX = /^(?:\[[^\]]* @ [\da-fx]+\] ?)+/i;

/** `  48000` in a list of supported values, which can be longer than the whole message. */
const LIST_ENTRY = /^\s{2}(?!Additional information: )/;

/** FFmpeg lines that follow from an error without telling what went wrong. */
const CONSEQUENCES = /^(?:frame=|Error opening output files|Error sending frames to consumers|Task finished with error code|Terminating thread with return code|Could not open encoder before EOF|Nothing was written into output file|Last message repeated)/;

/** The end of an engine log, where the reason stands, without FFmpeg's statistics and follow-up messages if possible. */
export function describeFailure(log: string, fallback: string): string {
  const lines = log.split(/\r?\n/).map((line) => line.replace(COMPONENT_PREFIX, '')).filter((line) => line.trim());
  const meaningful = lines.filter((line) => !LIST_ENTRY.test(line) && !CONSEQUENCES.test(line));
  const relevant = meaningful.length ? meaningful : lines;
  return (relevant.slice(-MESSAGE_LINES).map((line) => line.trim()).join('\n') || fallback).slice(0, MAX_MESSAGE_LENGTH);
}

export function unreadableSource(sourcePath: string): Error {
  return new Error(`媒体文件不存在或无法读取：${sourcePath}`);
}

interface Expectation {
  /** Name shown when the log is empty. */
  program: string;
  log: string;
  successCodes: number[];
}

export function assertSucceeded(result: ProcessResult, { program, log, successCodes }: Expectation): void {
  if (result.failure) throw new Error(result.error);
  if (result.code !== null && successCodes.includes(result.code)) return;
  throw new Error(describeFailure(log, `${program} 退出码 ${result.code ?? 'unknown'}`));
}
