export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MINIMUM_WINDOW_SIZE = { width: 1080, height: 680 };

/** Space kept between the window and the edges of the screen. */
const SCREEN_MARGIN = 12;
/** The size a window may still take on a screen too small for the usual minimum. */
const SMALL_SCREEN_SIZE = { width: 720, height: 560 };

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function fitWindowBounds(current: Bounds, workArea: Bounds, requested: { width: number; height: number }): Bounds {
  const availableWidth = Math.max(SMALL_SCREEN_SIZE.width, workArea.width - SCREEN_MARGIN * 2);
  const availableHeight = Math.max(SMALL_SCREEN_SIZE.height, workArea.height - SCREEN_MARGIN * 2);
  const width = Math.round(clamp(requested.width, Math.min(MINIMUM_WINDOW_SIZE.width, availableWidth), availableWidth));
  const height = Math.round(clamp(requested.height, Math.min(MINIMUM_WINDOW_SIZE.height, availableHeight), availableHeight));
  return {
    // The top-left corner stays where the user put it. Resizing around the centre
    // would let repeated page changes walk the window down the screen.
    x: Math.round(clamp(current.x, workArea.x + SCREEN_MARGIN, workArea.x + workArea.width - width - SCREEN_MARGIN)),
    y: Math.round(clamp(current.y, workArea.y + SCREEN_MARGIN, workArea.y + workArea.height - height - SCREEN_MARGIN)),
    width,
    height,
  };
}

function easeOut(progress: number): number {
  return 1 - (1 - clamp(progress, 0, 1)) ** 3;
}

export function interpolateBounds(from: Bounds, to: Bounds, progress: number): Bounds {
  const eased = easeOut(progress);
  const between = (start: number, end: number) => Math.round(start + (end - start) * eased);
  return {
    x: between(from.x, to.x),
    y: between(from.y, to.y),
    width: between(from.width, to.width),
    height: between(from.height, to.height),
  };
}
