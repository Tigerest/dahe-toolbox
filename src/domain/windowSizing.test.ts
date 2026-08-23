import { describe, expect, it } from 'vitest';
import { preferredWindowSize } from './windowSizing';

describe('semantic window sizing', () => {
  it('allocates more readable space for resource-heavy editors', () => {
    const tracks = preferredWindowSize({ taskCount: 1, resourceView: 'tracks', resourceCount: 4, panelExpanded: true, diagnosticsOpen: false, mkvEditor: true });
    const chapters = preferredWindowSize({ taskCount: 8, resourceView: 'chapters', resourceCount: 20, panelExpanded: true, diagnosticsOpen: false, mkvEditor: true });
    expect(chapters.width).toBeGreaterThan(tracks.width);
    expect(chapters.height).toBeGreaterThan(tracks.height);
  });
});
