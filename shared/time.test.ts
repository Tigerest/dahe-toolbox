import { describe, expect, it } from 'vitest';
import { parseTimestamp, parseTrimRange, trimmedDuration } from './time';

describe('timestamps', () => {
  it.each([
    ['00:01:30.500', 90.5],
    ['01:30', 90],
    [' 100:00:00 ', 360_000],
    ['0:5', 5],
  ])('reads %s', (text, seconds) => {
    expect(parseTimestamp(text)).toBe(seconds);
  });

  it.each(['', '90', '1:60', '00:61:00', '-1:00', '1:2:3:4', 'abc'])('rejects "%s"', (text) => {
    expect(parseTimestamp(text)).toBeNull();
  });
});

describe('trim ranges', () => {
  it('treats blank fields as open ends', () => {
    expect(parseTrimRange({ trimStart: ' ', trimEnd: '' })).toEqual({ start: undefined, end: undefined });
    expect(parseTrimRange({ trimStart: '', trimEnd: '00:10' })).toEqual({ start: undefined, end: 10 });
  });

  it('explains unreadable and reversed ranges', () => {
    expect(() => parseTrimRange({ trimStart: '90', trimEnd: '' })).toThrow('时间格式无效');
    expect(() => parseTrimRange({ trimStart: '00:10', trimEnd: '00:10' })).toThrow('必须晚于起点');
    expect(() => parseTrimRange({ trimStart: '', trimEnd: '00:00' })).toThrow('必须晚于起点');
  });

  it('measures only the part that will be written', () => {
    expect(trimmedDuration(40, {})).toBe(40);
    expect(trimmedDuration(40, { start: 10, end: 14 })).toBe(4);
    expect(trimmedDuration(40, { start: 10 })).toBe(30);
    expect(trimmedDuration(40, { start: 10, end: 90 })).toBe(30);
    expect(trimmedDuration(40, { start: 50 })).toBe(0);
  });
});
