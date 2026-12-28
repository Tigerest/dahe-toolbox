import { useState, type HTMLAttributes } from 'react';
import { holdsFiles, pathOfFile, staysInside } from './fileDrag';

interface FileDrop {
  isDragging: boolean;
  /** Spread on the element that accepts the files. */
  dropTarget: HTMLAttributes<HTMLElement>;
}

export function useFileDrop(onDrop: (paths: string[]) => void): FileDrop {
  const [isDragging, setIsDragging] = useState(false);
  const stopDragging = () => setIsDragging(false);

  return {
    isDragging,
    dropTarget: {
      // A nested drop zone stops the bubbling and takes the files itself. Clearing the
      // state while capturing keeps this target idle whenever the pointer is over one.
      onDragEnterCapture: stopDragging,
      onDropCapture: stopDragging,
      onDragEnter: (event) => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        setIsDragging(true);
      },
      onDragOver: (event) => event.preventDefault(),
      onDragLeave: (event) => {
        event.preventDefault();
        if (!staysInside(event)) stopDragging();
      },
      onDrop: (event) => {
        event.preventDefault();
        // A browser never reveals the path, so the name stands in for it there.
        onDrop([...event.dataTransfer.files].map((file) => (window.desktopApi ? pathOfFile(file) : file.name)));
      },
    },
  };
}
