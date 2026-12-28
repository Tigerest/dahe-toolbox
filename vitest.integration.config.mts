import { defineConfig } from 'vitest/config';

/** Runs the real FFmpeg and MKVToolNix binaries. Each file is independent, so they run side by side. */
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 45_000,
    hookTimeout: 45_000,
    maxWorkers: 4,
  },
});
