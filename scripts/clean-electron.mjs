import { rm } from 'node:fs/promises';
import path from 'node:path';

const target = path.resolve(process.cwd(), 'dist-electron');
if (path.basename(target) !== 'dist-electron' || path.dirname(target) !== process.cwd()) {
  throw new Error(`Refusing to clean unexpected path: ${target}`);
}
await rm(target, { recursive: true, force: true });
