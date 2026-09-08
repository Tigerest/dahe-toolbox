import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { inspectWithMkvmerge } from './mkvInspection';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

function processFixture() {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
  vi.mocked(spawn).mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);
  return child;
}

describe('MKV process output delivery', () => {
  it('reads trailing identification data delivered after the process exits', async () => {
    const child = processFixture();
    const result = inspectWithMkvmerge('mkvmerge', 'C:/Media/movie.mkv');
    const outcome = result.then(value => ({ value }), error => ({ error }));
    const json = JSON.stringify({ container: { type: 'Matroska' }, tracks: [{ id: 1, type: 'audio', codec: 'AAC', properties: { track_name: '中文音轨' } }] });
    child.stdout.emit('data', Buffer.from(json.slice(0, 20)));
    child.emit('exit', 0);
    child.stdout.emit('data', Buffer.from(json.slice(20)));
    child.emit('close', 0);
    expect(await outcome).toMatchObject({ value: { tracks: [{ name: '中文音轨', type: 'audio' }] } });
  });

  it('keeps the final diagnostic when stderr drains after a failed process exits', async () => {
    const child = processFixture();
    const result = inspectWithMkvmerge('mkvmerge', 'C:/Media/movie.mkv');
    const outcome = result.catch(error => error.message);
    child.emit('exit', 2);
    child.stderr.emit('data', Buffer.from('The input file is damaged.'));
    child.emit('close', 2);
    expect(await outcome).toBe('The input file is damaged.');
  });
});
