import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useWorkspaceActions, useWorkspaceState } from '../../state/context';

export function ToastMessage() {
  const { toast } = useWorkspaceState();
  const actions = useWorkspaceActions();
  if (!toast) return null;
  return (
    <div role="status" aria-live="polite" className={`toast toast-${toast.kind}`}>
      {toast.kind === 'ok' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}
      {toast.message}
      <button onClick={() => actions.dismissToast()} aria-label="关闭提示"><X size={14} /></button>
    </div>
  );
}
