import type { WorkspaceActions } from '../types';
import type { ActionContext } from './context';

export async function detectEngines({ store, desktop }: ActionContext, refresh: boolean): Promise<void> {
  try {
    if (!desktop) return;
    const [engines, capabilities] = await Promise.all([desktop.detectEngines(refresh), desktop.detectFfmpegCapabilities(refresh)]);
    store.setState({ engines, capabilities });
  } finally {
    store.setState({ engineCheck: 'done' });
  }
}

export function createApplicationActions(context: ActionContext) {
  const { store, desktop, notify } = context;
  return {
    refreshEngines: async () => {
      if (!desktop || store.getState().engineCheck !== 'done') return;
      store.setState({ engineCheck: 'checking' });
      try {
        await detectEngines(context, true);
        notify('核心与硬件检测已更新。');
      } catch (error) {
        notify(`检测失败：${String(error)}`, 'error');
      }
    },
  } satisfies Partial<WorkspaceActions>;
}
