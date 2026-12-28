import { describe, expect, it } from 'vitest';
import { formatCommand, parseArgumentString } from './arguments';

describe('custom arguments', () => {
  it('splits on spaces outside quotes and never interprets shell syntax', () => {
    expect(parseArgumentString('-metadata title="My Video" -movflags +faststart')).toEqual(['-metadata', 'title=My Video', '-movflags', '+faststart']);
    expect(parseArgumentString("-vf 'scale=1280:-2' ; rm -rf")).toEqual(['-vf', 'scale=1280:-2', ';', 'rm', '-rf']);
  });

  it('keeps backslashes in Windows paths unless they escape inside double quotes', () => {
    expect(parseArgumentString('C:\\fonts\\a.ttf "say \\"hi\\""')).toEqual(['C:\\fonts\\a.ttf', 'say "hi"']);
  });

  it('reports an open quote', () => {
    expect(() => parseArgumentString('-metadata "title')).toThrow('未闭合的引号');
  });

  it('quotes arguments for display only where a reader would need it', () => {
    expect(formatCommand('ffmpeg', ['-i', 'D:\\My Media\\a.mkv', '-n', ''])).toBe('ffmpeg -i "D:\\My Media\\a.mkv" -n ""');
  });
});
