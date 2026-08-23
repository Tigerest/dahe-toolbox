import { describe, expect, it } from 'vitest';
import { fitWindowBounds, interpolateBounds } from './windowSizing';

describe('adaptive native window sizing', () => {
  it('clamps to the display work area and keeps the window visible', () => {
    expect(fitWindowBounds({ x: 100, y: 50, width: 1200, height: 800 }, { x: 0, y: 0, width: 1366, height: 768 }, { width: 1600, height: 1100 }))
      .toEqual({ x: 12, y: 12, width: 1342, height: 744 });
  });

  it('interpolates every bound and lands exactly on the target', () => {
    const from = { x: 0, y: 0, width: 1000, height: 700 };
    const to = { x: 20, y: 10, width: 1500, height: 900 };
    expect(interpolateBounds(from, to, 0)).toEqual(from);
    expect(interpolateBounds(from, to, 1)).toEqual(to);
    expect(interpolateBounds(from, to, .5).width).toBeGreaterThan(1250);
  });
});
