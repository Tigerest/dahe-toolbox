import { describe, expect, it } from 'vitest';
import { appendToBaseName, joinPath, pathKey, splitPath, withCompanionFiles } from './paths';

describe('media paths', () => {
  it('splits Windows and POSIX paths', () => {
    expect(splitPath('D:\\番剧\\第 1 话.v2.mkv')).toEqual({
      directory: 'D:\\番剧', fileName: '第 1 话.v2.mkv', baseName: '第 1 话.v2', extension: 'mkv', separator: '\\',
    });
    expect(splitPath('/Volumes/剪辑/clip')).toMatchObject({ directory: '/Volumes/剪辑', baseName: 'clip', extension: '', separator: '/' });
  });

  it('does not take a leading dot for an extension', () => {
    expect(splitPath('C:\\media\\.hidden')).toMatchObject({ baseName: '.hidden', extension: '' });
  });

  it('joins without doubling the separator of a drive root', () => {
    expect(joinPath('D:\\', 'a.mkv', '\\')).toBe('D:\\a.mkv');
    expect(joinPath('', 'a.mkv', '\\')).toBe('a.mkv');
  });

  it('compares paths the way Windows does', () => {
    expect(pathKey('D:/Media/A.MKV')).toBe(pathKey('d:\\media\\a.mkv'));
  });

  it('numbers the file name and ignores dots in folders', () => {
    expect(appendToBaseName('D:\\out\\clip.mkv', '_2')).toBe('D:\\out\\clip_2.mkv');
    expect(appendToBaseName('D:\\v1.0\\clip', '_2')).toBe('D:\\v1.0\\clip_2');
  });

  it('knows that VobSub is a pair of files', () => {
    expect(withCompanionFiles('D:\\out\\sub.IDX')).toEqual(['D:\\out\\sub.IDX', 'D:\\out\\sub.sub']);
    expect(withCompanionFiles('D:\\out\\sub.srt')).toEqual(['D:\\out\\sub.srt']);
  });
});
