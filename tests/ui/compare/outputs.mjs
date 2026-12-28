import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { run } from '../lib/processes.mjs';
import { compareValues } from './compareValues.mjs';

/** Random identifiers and the time of writing, which muxers store in every file. */
const VOLATILE_FIELD = /^(uid|segment_uid|date_local|date_utc|creation_time|filename|file_name|(tag_)?_statistics_writing_date_utc.*)$/i;

/** Matroska stores a random identifier in as few bytes as it needs, so equal exports differ by some bytes. */
const SIZE_TOLERANCE_BYTES = 16;

function withoutVolatileFields(value) {
  if (Array.isArray(value)) return value.map(withoutVolatileFields);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([name]) => !VOLATILE_FIELD.test(name))
    .map(([name, content]) => [name, withoutVolatileFields(content)]));
}

async function readJson(command, args) {
  return withoutVolatileFields(JSON.parse(await run(command, args)));
}

async function probe(file, ffprobe) {
  const { format, streams, chapters } = await readJson(
    ffprobe,
    ['-v', 'error', '-show_format', '-show_streams', '-show_chapters', '-of', 'json', file],
  );
  // The bit rate follows from the size, which is compared on its own.
  const { size, bit_rate, ...container } = format;
  // The `id` of a chapter is one of the random identifiers.
  return { format: container, streams, chapters: chapters.map(({ id, ...chapter }) => chapter) };
}

/** The structure as FFmpeg and MKVToolNix see it, and a hash of the encoded data of every stream. */
async function describeMedia(file, { ffmpeg, ffprobe, mkvmerge }) {
  const [ffprobeView, mkvmergeView, content] = await Promise.all([
    probe(file, ffprobe),
    readJson(mkvmerge, ['-J', file]),
    run(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:v?', '-map', '0:a?', '-map', '0:s?', '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-']),
  ]);
  return { size: (await stat(file)).size, ffprobe: ffprobeView, mkvmerge: mkvmergeView, content: content.trim().split(/\r?\n/) };
}

/** Describes every file that an app added to a folder of media, by file name. */
export async function describeOutputs(directory, mediaNames, engines) {
  const names = (await readdir(directory)).filter((name) => !mediaNames.includes(name));
  const descriptions = await Promise.all(names.map((name) => describeMedia(path.join(directory, name), engines)));
  return Object.fromEntries(names.map((name, index) => [name, descriptions[index]]));
}

function withoutSizes(outputs) {
  return Object.fromEntries(Object.entries(outputs).map(([name, { size, ...description }]) => [name, description]));
}

function compareSizes(before, after) {
  return Object.keys(before)
    .filter((name) => name in after && Math.abs(before[name].size - after[name].size) > SIZE_TOLERANCE_BYTES)
    .map((name) => ({ path: `${name}.size`, before: before[name].size, after: after[name].size }));
}

/** Lists the differences between the exports of two builds, described by `describeOutputs`. */
export function compareOutputs(before, after) {
  return [...compareSizes(before, after), ...compareValues(withoutSizes(before), withoutSizes(after))];
}
