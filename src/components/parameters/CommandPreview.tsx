import { Check, Clipboard } from 'lucide-react';

interface CommandPreviewProps {
  command?: string;
  copied: boolean;
  onCopy: () => void;
}

export function CommandPreview({ command, copied, onCopy }: CommandPreviewProps) {
  return (
    <div className="command-preview">
      <div>
        <span>生成的命令</span>
        <button type="button" onClick={onCopy} disabled={!command}>
          {copied ? <Check size={15} /> : <Clipboard size={15} />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <code>{command ?? '添加或选中任务后，在这里显示完整命令。'}</code>
    </div>
  );
}
