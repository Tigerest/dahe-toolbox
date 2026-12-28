import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectMedia } from './identification';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

const MEDIA = 'C:/Media/movie.mkv';

function processFixture() {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
  vi.mocked(spawn).mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);
  return child;
}

function finish(child: ReturnType<typeof processFixture>, code: number, stdout = '') {
  child.stdout.emit('data', Buffer.from(stdout));
  child.emit('close', code);
}

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(spawn).mockReset();
});

describe('inspectMedia', () => {
  it('reads trailing identification data delivered after the process exits', async () => {
    const child = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    const json = JSON.stringify({ container: { type: 'Matroska' }, tracks: [{ id: 1, type: 'audio', codec: 'AAC', properties: { track_name: '中文音轨' } }] });
    child.stdout.emit('data', Buffer.from(json.slice(0, 20)));
    child.emit('exit', 0);
    child.stdout.emit('data', Buffer.from(json.slice(20)));
    child.emit('close', 0);
    expect(await result).toMatchObject({ tracks: [{ name: '中文音轨', type: 'audio' }] });
  });

  it('keeps characters whose bytes arrive in different chunks', async () => {
    const child = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    for (const byte of Buffer.from(JSON.stringify({ tracks: [{ id: 0, properties: { track_name: '简体中文 😀' } }] }))) child.stdout.emit('data', Buffer.from([byte]));
    child.emit('close', 0);
    expect((await result).tracks[0].name).toBe('简体中文 😀');
  });

  it('keeps the final diagnostic when stderr drains after a failed process exits', async () => {
    const child = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    child.emit('exit', 2);
    child.stderr.emit('data', Buffer.from('The input file is damaged.'));
    child.emit('close', 2);
    await expect(result).rejects.toThrow('The input file is damaged.');
  });

  it('explains failures without a diagnostic', async () => {
    const silent = processFixture();
    const failed = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    finish(silent, 2);
    await expect(failed).rejects.toThrow('mkvmerge 识别失败，退出码 2');

    const missing = processFixture();
    const unavailable = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    missing.emit('error', new Error('spawn mkvmerge ENOENT'));
    await expect(unavailable).rejects.toThrow('无法启动 mkvmerge：spawn mkvmerge ENOENT');

    const truncated = processFixture();
    const unreadable = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    finish(truncated, 0, '{"tracks": [');
    await expect(unreadable).rejects.toThrow('无法解析 mkvmerge 返回的媒体信息');
  });

  it('gives up after 15 seconds', async () => {
    vi.useFakeTimers();
    const child = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge' }, MEDIA);
    const outcome = expect(result).rejects.toThrow('读取媒体轨道超时');
    vi.advanceTimersByTime(14_999);
    expect(child.kill).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(child.kill).toHaveBeenCalledOnce();
    await outcome;
  });

  it('reads the chapters with mkvextract when the file has any', async () => {
    const identification = processFixture();
    const extraction = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge', mkvextract: 'mkvextract' }, MEDIA);
    finish(identification, 0, JSON.stringify({ container: { type: 'Matroska' }, chapters: [{ num_entries: 1 }] }));
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2));
    const [executable, args] = vi.mocked(spawn).mock.calls[1];
    expect([executable, args[0], args[1]]).toEqual(['mkvextract', MEDIA, 'chapters']);
    await writeFile(args[2], '<Chapters><EditionEntry><ChapterAtom><ChapterAtom /></ChapterAtom></EditionEntry></Chapters>');
    finish(extraction, 0);
    expect(await result).toMatchObject({ chapterEntries: 2, chapterEditions: [{ chapters: [{ children: [{}] }] }] });
  });

  it('lets mkvmerge convert the chapters of other containers first', async () => {
    const [identification, conversion, extraction] = [processFixture(), processFixture(), processFixture()];
    const result = inspectMedia({ mkvmerge: 'mkvmerge', mkvextract: 'mkvextract' }, 'C:/Media/movie.mp4');
    finish(identification, 0, JSON.stringify({ container: { type: 'QuickTime/MP4' }, chapters: [{ num_entries: 1 }] }));
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2));
    const [converter, conversionArgs] = vi.mocked(spawn).mock.calls[1];
    expect([converter, conversionArgs.at(-1)]).toEqual(['mkvmerge', 'C:/Media/movie.mp4']);
    finish(conversion, 1);
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(3));
    const [, extractionArgs] = vi.mocked(spawn).mock.calls[2];
    expect(extractionArgs[0]).toBe(conversionArgs[conversionArgs.indexOf('--output') + 1]);
    await writeFile(extractionArgs[2], '<Chapters><EditionEntry><ChapterAtom /></EditionEntry></Chapters>');
    finish(extraction, 0);
    expect((await result).chapterEditions).toHaveLength(1);
  });

  it('reads the titles as single bytes when the titles are not UTF-8, and reports the first problem', async () => {
    const [identification, first, second] = [processFixture(), processFixture(), processFixture()];
    const result = inspectMedia({ mkvmerge: 'mkvmerge', mkvextract: 'mkvextract' }, 'C:/Media/movie.mp4');
    const outcome = expect(result).rejects.toThrow('Error: The titles are not UTF-8.');
    finish(identification, 0, JSON.stringify({ container: { type: 'QuickTime/MP4' }, chapters: [{ num_entries: 1 }] }));
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2));
    finish(first, 2, 'mkvmerge v100.0\r\nError: The titles are not UTF-8.\r\n');
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(3));
    const charsets = vi.mocked(spawn).mock.calls.slice(1).map(([, args]) => args[args.indexOf('--chapter-charset') + 1]);
    expect(charsets).toEqual(['UTF-8', 'ISO-8859-1']);
    finish(second, 2, 'Error: another problem');
    await outcome;
  });

  it('does not start mkvextract for a file without chapters', async () => {
    const child = processFixture();
    const result = inspectMedia({ mkvmerge: 'mkvmerge', mkvextract: 'mkvextract' }, MEDIA);
    finish(child, 0, '{}');
    expect((await result).chapterEditions).toEqual([]);
    expect(spawn).toHaveBeenCalledOnce();
  });
});
