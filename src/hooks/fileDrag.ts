import type { DragEvent } from 'react';

/** What both drop zones, the window and the track list, need to know about a drag. */

export function holdsFiles(event: DragEvent<HTMLElement>): boolean {
  return event.dataTransfer.types.includes('Files');
}

/** Moving between two elements inside a drop zone also fires `dragleave`. */
export function staysInside(event: DragEvent<HTMLElement>): boolean {
  return event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
}

/** Empty for dragged content that is not a file on disk, and outside the desktop app. */
export function pathOfFile(file: File): string {
  try {
    return window.desktopApi?.getPathForFile(file) ?? '';
  } catch {
    return '';
  }
}
