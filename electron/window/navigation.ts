import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where the interface is loaded from. */
export interface PageLocation {
  /** Set while developing, when Vite serves the page. */
  developmentUrl?: string;
  filePath: string;
}

/** True when the address is the app's own page. Dropped files and links must never replace it. */
export function isAppPage(address: string, page: PageLocation): boolean {
  try {
    const target = new URL(address);
    return page.developmentUrl
      ? target.origin === new URL(page.developmentUrl).origin
      // An empty relative path means the same file, also when only the case of a Windows path differs.
      : path.relative(page.filePath, fileURLToPath(target)) === '';
  } catch {
    return false;
  }
}
