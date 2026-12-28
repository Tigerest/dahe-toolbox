import { useState, useSyncExternalStore } from 'react';
import type { FeatureId } from '../../shared/types';
import { FEATURE_UI } from '../domain/featureUi';

const STORAGE_KEY = 'dahe.editor-heights.v1';
const MINIMUM_HEIGHT = 300;

export interface EditorHeight {
  height: number;
  minimum: number;
  maximum: number;
  resize(height: number): void;
  reset(): void;
}

function isHeight(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= MINIMUM_HEIGHT;
}

function readHeights(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, value]) => isHeight(value)));
  } catch {
    return {};
  }
}

function saveHeights(heights: Record<string, number>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(heights));
  } catch {
    // The panel stays resizable without storage; the height is just not remembered.
  }
}

function subscribeToResize(listener: () => void): () => void {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

const viewportHeightNow = (): number => window.innerHeight;

/** Height of the parameter panel, remembered per feature and kept inside the current window. */
export function useEditorHeight(featureId: FeatureId): EditorHeight {
  const [heights, setHeights] = useState(readHeights);
  const viewportHeight = useSyncExternalStore(subscribeToResize, viewportHeightNow);

  const defaultHeight = FEATURE_UI[featureId].layout === 'composition'
    ? Math.max(380, viewportHeight - 580)
    : Math.max(440, viewportHeight - 375);
  const maximum = Math.max(600, viewportHeight - 150);

  const change = (next: Record<string, number>) => {
    setHeights(next);
    saveHeights(next);
  };

  return {
    height: Math.min(maximum, Math.max(MINIMUM_HEIGHT, heights[featureId] ?? defaultHeight)),
    minimum: MINIMUM_HEIGHT,
    maximum,
    resize: (height) => change({ ...heights, [featureId]: height }),
    reset: () => change(Object.fromEntries(Object.entries(heights).filter(([id]) => id !== featureId))),
  };
}
