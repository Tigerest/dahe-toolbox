import { Boxes, CircleAlert, CircleCheck, Settings2 } from 'lucide-react';
import type { EngineName } from '../../../shared/ipc';
import { useWorkspaceState } from '../../state/context';
import { NO_RUNTIME_MESSAGE } from '../diagnostics/messages';

const SUMMARISED_ENGINES: EngineName[] = ['ffmpeg', 'mpv', 'mkvmerge'];

export function TitleBar({ onOpenDiagnostics }: { onOpenDiagnostics: () => void }) {
  return (
    <header className="app-titlebar">
      <div className="brand-mark"><Boxes size={19} /></div>
      <div className="brand-copy"><strong>大河工具箱</strong><span>Dahe Toolbox</span></div>
      <div className="titlebar-spacer" />
      <div className="engine-summary no-drag">
        {SUMMARISED_ENGINES.map((name) => <EngineBadge key={name} name={name} />)}
      </div>
      <button type="button" className="title-settings no-drag" title="核心与硬件检测" onClick={onOpenDiagnostics}>
        <Settings2 size={16} /><span>核心检测</span>
      </button>
    </header>
  );
}

function EngineBadge({ name }: { name: EngineName }) {
  const { engines, engineCheck } = useWorkspaceState();
  const engine = engines.find((item) => item.name === name);
  const ready = engine?.state === 'ready';
  const detail = engine?.version ?? engine?.error ?? (engineCheck === 'done' ? NO_RUNTIME_MESSAGE : '检测中');
  return (
    <span className={ready ? 'is-ready' : ''} title={detail}>
      {ready ? <CircleCheck size={13} /> : <CircleAlert size={13} />}{name}
    </span>
  );
}
