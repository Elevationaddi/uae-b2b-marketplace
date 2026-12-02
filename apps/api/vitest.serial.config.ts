import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Tests that change platform-wide state (emergency controls). Run after the parallel suite. */
export default defineConfig({
  test: {
    include: ['test/**/*.serial.test.ts'],
    testTimeout: 60_000,
    pool: 'forks',
    fileParallelism: false,
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
