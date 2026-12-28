import { rm } from 'node:fs/promises';

/** Compiled files of deleted or moved sources would otherwise stay behind and be packaged. */
await rm(new URL('../dist-electron', import.meta.url), { recursive: true, force: true });
