export interface RectangleLike { x: number; y: number; width: number; height: number }

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function emphasizedBezier(progress: number): number {
  const t = clamp(progress, 0, 1);
  const oneMinus = 1 - t;
  return 3 * oneMinus * oneMinus * t + 3 * oneMinus * t * t + t * t * t;
}

export function fitWindowBounds(
  current: RectangleLike,
  workArea: RectangleLike,
  requested: { width: number; height: number },
): RectangleLike {
  const margin = 12;
  const availableWidth = Math.max(720, workArea.width - margin * 2);
  const availableHeight = Math.max(560, workArea.height - margin * 2);
  const width = Math.round(clamp(requested.width, Math.min(1080, availableWidth), availableWidth));
  const height = Math.round(clamp(requested.height, Math.min(680, availableHeight), availableHeight));
  const centeredX = current.x + (current.width - width) / 2;
  const centeredY = current.y + (current.height - height) / 2;
  return {
    width,
    height,
    x: Math.round(clamp(centeredX, workArea.x + margin, workArea.x + workArea.width - width - margin)),
    y: Math.round(clamp(centeredY, workArea.y + margin, workArea.y + workArea.height - height - margin)),
  };
}

export function interpolateBounds(from: RectangleLike, to: RectangleLike, progress: number): RectangleLike {
  const eased = emphasizedBezier(progress);
  const value = (start: number, end: number) => Math.round(start + (end - start) * eased);
  return { x: value(from.x, to.x), y: value(from.y, to.y), width: value(from.width, to.width), height: value(from.height, to.height) };
}
