import { mkdtemp, readFile, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionTask, TaskParameters } from '../../shared/types';
import { DEFAULT_PARAMETERS } from '../../src/domain/features';
import { produceOutputs } from './outputs';

let workspace: string;
let source: string;
let output: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'outputs-test-'));
  source = path.join(workspace, 'source.mkv');
  output = path.join(workspace, 'new', 'folder', 'output.mkv');
  await writeFile(source, 'source');
});

afterEach(() => rm(workspace, { recursive: true, force: true }));

function task(parameters: Partial<TaskParameters> = {}): ExecutionTask {
  return {
    id: 'task',
    engine: 'mkvmerge',
    featureId: 'mkv-workshop',
    sources: [source],
    outputDirectory: path.dirname(output),
    outputPath: output,
    parameters: { ...DEFAULT_PARAMETERS, ...parameters },
  };
}

const exists = (filePath: string) => stat(filePath).then(() => true, () => false);

describe('produceOutputs', () => {
  it('creates the folder and copies the timestamps of the source', async () => {
    await utimes(source, new Date('2020-01-02T03:04:05Z'), new Date('2021-02-03T04:05:06Z'));
    await produceOutputs(task(), { paths: [output] }, () => writeFile(output, 'result'));
    expect((await stat(output)).mtime.toISOString()).toBe('2021-02-03T04:05:06.000Z');
  });

  it('accepts the root of a drive as the folder', async () => {
    const name = path.join(path.parse(workspace).root, 'dahe-toolbox-never-written.mkv');
    const write = vi.fn(async () => undefined);
    await produceOutputs(task({ preserveTimestamp: false }), { paths: [name] }, write);
    expect(write).toHaveBeenCalledOnce();
  });

  it('explains why a folder cannot be created', async () => {
    await writeFile(path.join(workspace, 'new'), 'a file where the folder should be');
    await expect(produceOutputs(task(), { paths: [output] }, vi.fn())).rejects.toThrow(/ENOTDIR|EEXIST/);
  });

  it('leaves the timestamps alone when the task says so', async () => {
    await utimes(source, new Date('2020-01-02T03:04:05Z'), new Date('2021-02-03T04:05:06Z'));
    await produceOutputs(task({ preserveTimestamp: false }), { paths: [output] }, () => writeFile(output, 'result'));
    expect((await stat(output)).mtime.getFullYear()).toBeGreaterThan(2021);
  });

  it('removes partial outputs of a failed run and passes the error on', async () => {
    const companion = path.join(workspace, 'output.sub');
    const failed = produceOutputs(task(), { paths: [output, companion] }, async () => {
      await writeFile(output, 'partial');
      throw new Error('编码失败');
    });
    await expect(failed).rejects.toThrow('编码失败');
    expect(await exists(output)).toBe(false);
  });

  it('replaces a file only after success, with the timestamps of the source', async () => {
    const existing = path.join(workspace, 'existing.mkv');
    await writeFile(existing, 'earlier result');
    await utimes(source, new Date('2020-01-02T03:04:05Z'), new Date('2021-02-03T04:05:06Z'));
    const failed = produceOutputs(task({ overwrite: true }), { paths: [existing, output] }, async (locate) => {
      await writeFile(locate(existing), 'partial');
      await writeFile(locate(output), 'partial');
      throw new Error('编码失败');
    });
    await expect(failed).rejects.toThrow('编码失败');
    expect(await readFile(existing, 'utf8')).toBe('earlier result');
    expect(await exists(output)).toBe(false);

    await produceOutputs(task({ overwrite: true }), { paths: [existing] }, (locate) => writeFile(locate(existing), 'result'));
    expect(await readFile(existing, 'utf8')).toBe('result');
    expect((await stat(existing)).mtime.toISOString()).toBe('2021-02-03T04:05:06.000Z');
  });

  it('keeps a finished file when its source is gone by then', async () => {
    await produceOutputs(task(), { paths: [output] }, async () => {
      await writeFile(output, 'result');
      await rename(source, `${source}.moved`);
    });
    expect(await readFile(output, 'utf8')).toBe('result');
  });

  it('does not replace a source, whatever its path looks like', async () => {
    const linked = path.join(workspace, 'linked');
    await symlink(workspace, linked, 'junction');
    const write = vi.fn();
    for (const spelling of [source, path.join(linked, 'source.mkv')]) {
      await expect(produceOutputs(task({ overwrite: true }), { paths: [spelling] }, write)).rejects.toThrow('输出路径与源文件相同，请更改后缀或输出目录。');
    }
    expect(write).not.toHaveBeenCalled();
    expect(await readFile(source, 'utf8')).toBe('source');
  });

  it('refuses to replace a file without permission', async () => {
    const write = vi.fn();
    await expect(produceOutputs(task(), { paths: [source] }, write)).rejects.toThrow('输出文件已存在；如需替换，请开启“允许覆盖”');
    expect(write).not.toHaveBeenCalled();
    expect(await readFile(source, 'utf8')).toBe('source');
  });
});
