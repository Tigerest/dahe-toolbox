import { GripHorizontal, Maximize2, RotateCcw } from 'lucide-react';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

const KEY_STEP = 24;
const ENLARGE_STEP = 220;

interface ResizeHandleProps {
  height: number;
  minimum: number;
  maximum: number;
  onChange: (height: number) => void;
  onReset: () => void;
}

export function ResizeHandle({ height, minimum, maximum, onChange, onReset }: ResizeHandleProps) {
  const drag = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);

  const change = (value: number) => onChange(Math.round(Math.min(maximum, Math.max(minimum, value))));

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startHeight: height };
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    change(drag.current.startHeight + drag.current.startY - event.clientY);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const cancelDrag = () => {
    drag.current = null;
  };

  const resizeWithKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const heightByKey: Record<string, number> = {
      ArrowUp: height + KEY_STEP,
      ArrowDown: height - KEY_STEP,
      Home: minimum,
      End: maximum,
    };
    if (!Object.hasOwn(heightByKey, event.key)) return;
    event.preventDefault();
    change(heightByKey[event.key]);
  };

  return (
    <div className="panel-resize-toolbar">
      <div
        className="panel-resize-handle"
        role="separator"
        tabIndex={0}
        aria-label="调整编辑区高度"
        aria-orientation="horizontal"
        aria-valuemin={minimum}
        aria-valuemax={maximum}
        aria-valuenow={Math.round(height)}
        aria-valuetext={`${Math.round(height)} 像素`}
        title="向上拖动扩大编辑区；方向键调整，双击恢复默认"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
        onDoubleClick={onReset}
        onKeyDown={resizeWithKey}
      >
        <GripHorizontal size={17} />
        <span>拖动调整编辑区高度</span>
      </div>
      <button className="text-button" onClick={() => change(height + ENLARGE_STEP)} disabled={height >= maximum} title="增加 220 像素">
        <Maximize2 size={12} />扩大
      </button>
      <button className="text-button" onClick={onReset} title="恢复当前功能的默认高度">
        <RotateCcw size={12} />默认高度
      </button>
    </div>
  );
}
