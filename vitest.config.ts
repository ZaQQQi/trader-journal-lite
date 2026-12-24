import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const rootDir = import.meta.dirname;
const appVersion = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version as string;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'],
    exclude: ['desktop/**', 'node_modules/**', 'dist/**'],
    setupFiles: ['./server/vitestLiveAppDataGuard.ts'],
    clearMocks: true,
  },
});
