import { screen, type BrowserWindow } from 'electron';
import type { FitWindowRequest, FitWindowResult } from '../../shared/ipc';
import { fitWindowBounds, interpolateBounds, type Bounds } from './sizing';

const ANIMATION_MS = 280;
const FRAME_MS = 16;
/** Size changes smaller than this are not worth an animation. */
const NOTICEABLE_PIXELS = 3;

const animations = new WeakMap<BrowserWindow, NodeJS.Timeout>();

function animateBounds(window: BrowserWindow, from: Bounds, to: Bounds): void {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (window.isDestroyed()) {
      clearInterval(timer);
      return;
    }
    const progress = Math.min(1, (Date.now() - startedAt) / ANIMATION_MS);
    window.setBounds(interpolateBounds(from, to, progress));
    if (progress === 1) clearInterval(timer);
  }, FRAME_MS);
  animations.set(window, timer);
}

/** Resizes the window for the current page, unless the user maximised it. */
export function fitWindow(window: BrowserWindow, request: FitWindowRequest): FitWindowResult {
  if (window.isMaximized() || window.isFullScreen()) return { applied: false, reason: 'managed-window' };
  const from = window.getBounds();
  const to = fitWindowBounds(from, screen.getDisplayMatching(from).workArea, request);
  clearInterval(animations.get(window));
  const noticeable = Math.abs(from.width - to.width) >= NOTICEABLE_PIXELS || Math.abs(from.height - to.height) >= NOTICEABLE_PIXELS;
  if (noticeable && !request.reducedMotion) animateBounds(window, from, to);
  else window.setBounds(to);
  return { applied: true, bounds: to };
}
