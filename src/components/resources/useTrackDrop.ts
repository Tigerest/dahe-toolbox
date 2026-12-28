import { useState, type HTMLAttributes } from 'react';
import { holdsFiles, pathOfFile, staysInside } from '../../hooks/fileDrag';

interface TrackDrop {
  isDragging: boolean;
  /** Spread on the element that accepts the files. */
  dropTarget: HTMLAttributes<HTMLElement>;
}

/**
 * Takes files dropped on the track list. The events stop here, because the whole
 * window is a drop zone too and would turn the same files into new tasks.
 */
export function useTrackDrop(blocked: boolean, onDrop: (paths: string[]) => void): TrackDrop {
  const [isDragging, setIsDragging] = useState(false);

  return {
    isDragging,
    dropTarget: {
      onDragEnter: (event) => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setIsDragging(true);
      },
      onDragOver: (event) => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
      },
      onDragLeave: (event) => {
        event.stopPropagation();
        if (!staysInside(event)) setIsDragging(false);
      },
      onDrop: (event) => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setIsDragging(false);
        onDrop([...event.dataTransfer.files].map(pathOfFile).filter(Boolean));
      },
    },
  };
}
