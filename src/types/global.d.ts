import type { DesktopApi } from '../../shared/ipc';

declare global {
  interface Window {
    /** Missing when the page is opened in an ordinary browser for UI work. */
    desktopApi?: DesktopApi;
  }
}
