import { describe, expect, it } from 'vitest';
import type { MkvAttachmentOption } from '../../shared/types';
import { matchAttachments } from './attachmentMetadata';

function option(fileName: string, size: number): MkvAttachmentOption {
  return {
    key: fileName, sourceIndex: 0, id: 1, selected: true, isNew: false, fileName: `renamed-${fileName}`, contentType: 'font/ttf', size,
    originalFileName: fileName, originalContentType: 'font/ttf', originalDescription: '',
  };
}

const written = (id: number, fileName: string, size: number, changes: object = {}) => ({ id, fileName, contentType: 'font/ttf', size, ...changes });

describe('matchAttachments', () => {
  it('finds attachments by their original name and size', () => {
    const matches = matchAttachments([option('a.ttf', 1), option('b.ttf', 2)], [written(1, 'new.ttf', 9), written(2, 'b.ttf', 2), written(3, 'a.ttf', 1)]);
    expect(matches.map(({ outputId }) => outputId)).toEqual([3, 2]);
  });

  it('tells attachments with equal properties apart by position', () => {
    const matches = matchAttachments([option('a.ttf', 1), option('a.ttf', 1)], [written(1, 'a.ttf', 1), written(2, 'a.ttf', 1)]);
    expect(matches.map(({ outputId }) => outputId)).toEqual([1, 2]);
  });

  it('finds an attachment that mkvmerge wrote once for several sources', () => {
    const matches = matchAttachments(
      [option('a.ttf', 1), option('a.ttf', 1), option('b.ttf', 2)],
      [written(1, 'a.ttf', 1), written(2, 'b.ttf', 2)],
    );
    expect(matches.map(({ outputId }) => outputId)).toEqual([1, 1, 2]);
  });

  it('trusts the UID more than the name', () => {
    const options = [{ ...option('old name.ttf', 1), uid: '11' }, { ...option('b.ttf', 2), uid: '22' }];
    const output = [written(1, 'b.ttf', 2, { uid: '22' }), written(2, 'new name.ttf', 1, { uid: '11' })];
    expect(matchAttachments(options, output).map(({ outputId }) => outputId)).toEqual([2, 1]);
  });

  it('finds a copy that mkvmerge dropped although its type was different', () => {
    const options = [option('a.ttf', 1), { ...option('a.ttf', 1), originalContentType: 'application/octet-stream' }, option('b.ttf', 2)];
    expect(matchAttachments(options, [written(1, 'a.ttf', 1), written(2, 'b.ttf', 2)]).map(({ outputId }) => outputId)).toEqual([1, 1, 2]);
  });

  it('tells attachments with different descriptions apart', () => {
    const options = [{ ...option('a.ttf', 1), originalDescription: '' }, { ...option('a.ttf', 1), originalDescription: 'bold' }];
    expect(matchAttachments(options, [written(1, 'a.ttf', 1, { description: 'bold' }), written(2, 'a.ttf', 1)]).map(({ outputId }) => outputId)).toEqual([2, 1]);
  });

  it('takes the first free attachment when the properties changed', () => {
    expect(matchAttachments([option('a.ttf', 1)], [written(4, 'other.ttf', 1)])[0].outputId).toBe(4);
  });

  it('reports an attachment that is missing in the output', () => {
    expect(() => matchAttachments([option('a.ttf', 1)], [])).toThrow('无法在输出文件中定位附件“a.ttf”');
  });
});
