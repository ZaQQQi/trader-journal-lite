import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';

export const E2E_USER = 'e2e-user';
export const E2E_PASS = 'E2ePassw0rd!';
export const E2E_EMAIL = 'e2e@example.test';

function norm(p: string) {
  return path.resolve(p).replaceAll('/', '\\').toLowerCase();
}

/** Same guards as e2e/assertSafeDataDir.mjs (kept in TS for Playwright CJS transform). */
export function assertForbiddenPorts(port: number) {
  const n = Number(port);
  if (n === 5173 || n === 5175) {
    throw new Error(`E2E must not use port ${n} (reserved for live WEB/Desktop)`);
  }
}

export function assertSafeE2eDataDir(appDir: string) {
  if (!appDir || !String(appDir).trim()) {
    throw new Error('E2E: TJ_APP_DIR must be set to a temporary directory');
  }
  const resolved = path.resolve(appDir);
  const n = norm(resolved);
  const journalRoot = path.resolve(process.cwd());
  const liveApp =
    process.env.LOCALAPPDATA && norm(path.join(process.env.LOCALAPPDATA, 'TraderJournal'));
  const liveAppData =
    process.env.LOCALAPPDATA &&
    norm(path.join(process.env.LOCALAPPDATA, 'TraderJournal', 'app-data'));
  const repoData = norm(path.join(journalRoot, 'data'));
  const bekap = norm('D:\\Progect\\BekapDeskopWeb');

  if (liveApp && (n === liveApp || n.startsWith(liveApp + '\\'))) {
    throw new Error(`E2E refused live TraderJournal path: ${resolved}`);
  }
  if (liveAppData && (n === liveAppData || n.startsWith(liveAppData + '\\'))) {
    throw new Error(`E2E refused live app-data path: ${resolved}`);
  }
  if (n === repoData || n.startsWith(repoData + '\\')) {
    throw new Error(`E2E refused repo data/ path: ${resolved}`);
  }
  if (n === bekap || n.startsWith(bekap + '\\')) {
    throw new Error(`E2E refused BekapDeskopWeb path: ${resolved}`);
  }
  const tmpRoot = norm(os.tmpdir());
  if (!n.startsWith(tmpRoot + '\\') && !n.startsWith(tmpRoot + '/')) {
    if (!n.includes('\\tj-e2e-') && !n.includes('/tj-e2e-')) {
      throw new Error(`E2E data dir must be under os.tmpdir(): ${resolved}`);
    }
  }
  return resolved;
}

export function readRuntime() {
  const file = path.join(process.cwd(), 'e2e', '.runtime.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    baseURL: string;
    port: number;
    appDir: string;
    dataDir: string;
  };
  assertForbiddenPorts(raw.port);
  assertSafeE2eDataDir(raw.appDir);
  const tmp = os.tmpdir().replaceAll('/', '\\').toLowerCase();
  expect(raw.appDir.replaceAll('/', '\\').toLowerCase().startsWith(tmp)).toBe(true);
  return raw;
}

export async function registerProfile(page: Page) {
  await page.goto('/');
  await page.getByTestId('auth-tab-register').click();
  await page.getByTestId('auth-register-username').fill(E2E_USER);
  await page.getByTestId('auth-register-email').fill(E2E_EMAIL);
  await page.getByTestId('auth-register-password').fill(E2E_PASS);
  await page.getByTestId('auth-register-confirm').fill(E2E_PASS);
  await page.getByTestId('auth-register-submit').click();
  await page.getByTestId('auth-recovery-continue').click({ timeout: 30_000 });
  await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
  // Guard against black screen: shell must have non-trivial content.
  const text = await page.getByTestId('app-shell').innerText();
  expect(text.length).toBeGreaterThan(20);
}

export async function loginProfile(page: Page, password = E2E_PASS) {
  await page.goto('/');
  // Prefer password form if PIN pad is showing.
  const usePassword = page.getByRole('button', { name: /парол|password/i });
  if (await usePassword.isVisible().catch(() => false)) {
    await usePassword.click();
  }
  await page.getByTestId('auth-tab-login').click().catch(() => undefined);
  await page.getByTestId('auth-login-username').fill(E2E_USER);
  await page.getByTestId('auth-login-password').fill(password);
  await page.getByTestId('auth-login-submit').click();
}

/** Sidebar group for grouped nav items (mirrors src/sidebarNavGroups.ts). */
const NAV_VIEW_GROUP: Partial<Record<string, string>> = {
  journal: 'trading',
  walletOrders: 'trading',
  spotTrading: 'trading',
  exchangeImport: 'trading',
  calendar: 'trading',
  priceAlerts: 'trading',
  markets: 'analysisCharts',
  analysis: 'analysisCharts',
  analytics: 'analysisCharts',
  multiCharts: 'analysisCharts',
  liquidateFun: 'analysisCharts',
  portfolio: 'capital',
  cashflow: 'capital',
  walletActivity: 'capital',
  myWallet: 'wallets',
  hyperWallet: 'wallets',
  whiteBird: 'wallets',
  paperBots: 'botsMonitoring',
  observation: 'botsMonitoring',
  whaleMonitor: 'botsMonitoring',
  calculators: 'tools',
  notepad: 'tools',
  landingMarkets: 'tools',
};

/** Clicks a sidebar nav item; expands its group first when collapsed (sm+ viewports). */
export async function clickNav(page: Page, viewId: string, groupId?: string) {
  const nav = page.getByTestId(`nav-${viewId}`);
  if (await nav.isVisible().catch(() => false)) {
    await nav.click();
    return;
  }
  const group = groupId ?? NAV_VIEW_GROUP[viewId];
  if (group) {
    const toggle = page.getByTestId(`nav-group-toggle-${group}`);
    if (await toggle.isVisible().catch(() => false)) {
      await toggle.click();
    }
  }
  await expect(nav).toBeVisible({ timeout: 15_000 });
  await nav.click();
}

export async function lockProfile(page: Page) {
  await page.getByTestId('nav-lock').click();
  await expect(page.getByTestId('auth-tabs')).toBeVisible({ timeout: 15_000 });
}

export async function dismissTradeForm(page: Page) {
  const cancel = page.getByTestId('trade-cancel');
  if (await cancel.isVisible().catch(() => false)) {
    await cancel.click();
  } else {
    await page.keyboard.press('Escape');
  }
  await expect(page.getByTestId('trade-asset')).toHaveCount(0, { timeout: 10_000 });
}

export async function openJournalNewTrade(page: Page) {
  await dismissTradeForm(page).catch(() => undefined);
  await clickNav(page, 'journal');
  await page.getByTestId('journal-new-trade').click();
  await expect(page.getByTestId('trade-asset')).toBeVisible();
}

export async function fillBasicTrade(
  page: Page,
  opts: {
    asset: string;
    side: 'long' | 'short';
    entry: number;
    margin: number;
    leverage: number;
  },
) {
  await page.getByTestId('trade-asset').fill(opts.asset);
  await page.getByTestId(`trade-side-${opts.side}`).click();
  await page.getByTestId('trade-entry-price').fill(String(opts.entry));
  await page.getByTestId('trade-margin').fill(String(opts.margin));
  await page.getByTestId('trade-leverage').fill(String(opts.leverage));
}

export async function mockNetworkApis(page: Page) {
  await page.route('**/api/onchain**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ balances: [], error: null }),
    });
  });
  await page.route('**/api/onchain/rpc**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          defaults: {},
          overrides: {},
          effective: {},
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route('**/api/exchange-import/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/credentials') && route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          binance: { configured: false },
          bybit: { configured: false },
          aster: { configured: false },
        }),
      });
      return;
    }
    if (url.includes('/preview')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ exchange: 'binance', drafts: [], fillCount: 0 }),
      });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });
  // Block accidental outbound exchange/RPC hosts.
  await page.route(/https?:\/\/(fapi\.binance|api\.bybit|fapi\.asterdex|tapi\.asterdex|eth\.|mainnet)/i, (route) =>
    route.abort(),
  );
}
