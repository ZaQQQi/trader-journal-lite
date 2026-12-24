import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const E2E_PORT = process.env.TJ_E2E_PORT || '5188';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${E2E_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'ru-RU',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node e2e/start-web-server.mjs',
    url: `${baseURL}/api/launcher-heartbeat`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      TJ_E2E_PORT: E2E_PORT,
    },
  },
});

/** Helper for specs: read runtime written by start-web-server. */
export function readE2eRuntime(): {
  baseURL: string;
  port: number;
  appDir: string;
  dataDir: string;
} {
  const file = path.join(process.cwd(), 'e2e', '.runtime.json');
  if (!fs.existsSync(file)) {
    throw new Error('e2e/.runtime.json missing — is the webServer running?');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as {
    baseURL: string;
    port: number;
    appDir: string;
    dataDir: string;
  };
}
