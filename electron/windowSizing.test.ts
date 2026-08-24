import { describe, expect, it } from 'vitest';
import { fitWindowBounds, interpolateBounds } from './windowSizing';

describe('adaptive native window sizing', () => {
  it('clamps to the display work area and keeps the window visible', () => {
    expect(fitWindowBounds({ x: 100, y: 50, width: 1200, height: 800 }, { x: 0, y: 0, width: 1366, height: 768 }, { width: 1600, height: 1100 }))
      .toEqual({ x: 12, y: 12, width: 1342, height: 744 });
  });

  it('keeps the top-left anchor stable while pages change size', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1080 };
    const initial = { x: 180, y: 96, width: 1450, height: 900 };
    const attachments = fitWindowBounds(initial, workArea, { width: 1510, height: 920 });
    const chapters = fitWindowBounds(attachments, workArea, { width: 1560, height: 960 });
    const tracksAgain = fitWindowBounds(chapters, workArea, { width: 1450, height: 900 });

    expect(attachments).toMatchObject({ x: 180, y: 96 });
    expect(chapters).toMatchObject({ x: 180, y: 96 });
    expect(tracksAgain).toMatchObject({ x: 180, y: 96 });
  });

  it('moves the anchor only enough to keep a larger page on screen', () => {
    const result = fitWindowBounds(
      { x: 500, y: 300, width: 1080, height: 680 },
      { x: 0, y: 0, width: 1600, height: 900 },
      { width: 1450, height: 820 },
    );
    expect(result).toEqual({ x: 138, y: 68, width: 1450, height: 820 });
  });

  it('interpolates every bound and lands exactly on the target', () => {
    const from = { x: 0, y: 0, width: 1000, height: 700 };
    const to = { x: 20, y: 10, width: 1500, height: 900 };
    expect(interpolateBounds(from, to, 0)).toEqual(from);
    expect(interpolateBounds(from, to, 1)).toEqual(to);
    expect(interpolateBounds(from, to, .5).width).toBeGreaterThan(1250);
  });
});
