import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: path.resolve(__dirname),
  test: {
    environment: 'node',
    include: ['electron/**/*.test.ts', 'scripts/**/*.test.ts'],
    exclude: ['node_modules/**', 'vendor/**', 'dist-electron/**', 'release/**'],
    setupFiles: ['./scripts/vitestLiveAppDataGuard.mjs'],
    clearMocks: true,
  },
});
