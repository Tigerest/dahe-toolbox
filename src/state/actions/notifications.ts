import type { Store } from '../store';
import type { WorkspaceActions, WorkspaceState } from '../types';

const OK_DURATION = 3500;
const PROBLEM_DURATION = 6500;

export function createNotificationActions(store: Store<WorkspaceState>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const dismissToast = () => {
    clearTimeout(timer);
    store.setState({ toast: null });
  };

  return {
    notify: (message, kind = 'ok') => {
      clearTimeout(timer);
      store.setState({ toast: { message, kind } });
      timer = setTimeout(dismissToast, kind === 'ok' ? OK_DURATION : PROBLEM_DURATION);
    },
    dismissToast,
  } satisfies Partial<WorkspaceActions>;
}
