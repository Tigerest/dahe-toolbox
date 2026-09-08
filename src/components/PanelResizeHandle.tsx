import { GripHorizontal, Maximize2, RotateCcw } from 'lucide-react';
import { useRef } from 'react';

interface Props {
  height: number;
  minimum: number;
  maximum: number;
  onChange: (height: number) => void;
  onReset: () => void;
}

export function PanelResizeHandle({ height, minimum, maximum, onChange, onReset }: Props) {
  const drag = useRef<{ pointer: number; y: number; height: number } | null>(null);
  const change = (value: number) => onChange(Math.round(Math.min(maximum, Math.max(minimum, value))));
  return <div className="panel-resize-toolbar">
    <div className="panel-resize-handle" role="separator" tabIndex={0} aria-label="调整编辑区高度" aria-orientation="horizontal" aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={Math.round(height)} aria-valuetext={`${Math.round(height)} 像素`} title="向上拖动扩大编辑区；方向键调整，双击恢复默认"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, y: event.clientY, height };
      }}
      onPointerMove={(event) => { if (drag.current?.pointer === event.pointerId) change(drag.current.height + drag.current.y - event.clientY); }}
      onPointerUp={(event) => { if (drag.current?.pointer === event.pointerId) { drag.current = null; event.currentTarget.releasePointerCapture(event.pointerId); } }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
          event.preventDefault(); change(event.key === 'Home' ? minimum : event.key === 'End' ? maximum : height + (event.key === 'ArrowUp' ? 24 : -24));
        }
      }}><GripHorizontal size={17} /><span>拖动调整编辑区高度</span></div>
    <button className="text-button" onClick={() => change(Math.min(maximum, height + 220))} disabled={height >= maximum} title="增加 220 像素"><Maximize2 size={12} />扩大</button>
    <button className="text-button" onClick={onReset} title="恢复当前功能的默认高度"><RotateCcw size={12} />默认高度</button>
  </div>;
}
