/**
 * Gold Dashboard @1440 — theme palette smoke shots (no gold lock-in).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, '.theme-screenshots');
const base = process.env.TJ_SHOT_BASE || 'http://127.0.0.1:5191';
const appDir = process.env.TJ_APP_DIR?.trim() || path.join(root, '.tj-dev-data');
const tokenFile = process.env.TJ_TOKEN_FILE?.trim() || path.join(appDir, '.api-token');
const user = `gdtv${Date.now().toString(36)}`;
const pass = 'GoldThemeVars1!';
const email = `${user}@example.test`;

const THEMES = [
  { id: 'gold-dark', file: 'gold-dash__theme-gold-dark-1440.png' },
  { id: 'slate', file: 'gold-dash__theme-slate-1440.png' },
  { id: 'ember', file: 'gold-dash__theme-ember-1440.png' },
  { id: 'okx', file: 'gold-dash__theme-okx-1440.png' },
  { id: 'win98', file: 'gold-dash__theme-win98-1440.png' },
  { id: 'glass', file: 'gold-dash__theme-glass-1440.png' },
];

fs.mkdirSync(outDir, { recursive: true });

function loadSeedTrades() {
  const seedPath = path.join(appDir, 'app-data', 'trades.json');
  if (fs.existsSync(seedPath)) {
    return JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  }
  return [];
}

async function ensureUnlocked(page) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByTestId('auth-tabs').or(page.getByTestId('app-shell')).waitFor({
    state: 'visible',
    timeout: 60_000,
  });
  if (await page.getByTestId('app-shell').isVisible().catch(() => false)) return;

  await page.getByTestId('auth-tab-register').click();
  await page.getByTestId('auth-register-username').fill(user);
  await page.getByTestId('auth-register-email').fill(email);
  await page.getByTestId('auth-register-password').fill(pass);
  await page.getByTestId('auth-register-confirm').fill(pass);
  await page.getByTestId('auth-register-submit').click();
  const cont = page.getByTestId('auth-recovery-continue');
  try {
    await cont.waitFor({ state: 'visible', timeout: 20_000 });
    await cont.click();
  } catch {
    /* shell */
  }
  await page.getByTestId('app-shell').waitFor({ state: 'visible', timeout: 60_000 });
}

async function injectTradesNoReload(page, trades) {
  const token = fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8').trim() : '';
  await page.evaluate(
    async ({ tradesPayload, apiToken }) => {
      localStorage.setItem('trade-journal:v1', JSON.stringify(tradesPayload));
      if (apiToken) {
        await fetch('/api/journal', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Journal-Token': apiToken,
          },
          body: JSON.stringify(tradesPayload),
        }).catch(() => undefined);
      }
      window.dispatchEvent(new Event('app-data-restored'));
    },
    { tradesPayload: trades, apiToken: token },
  );
  await page.waitForTimeout(500);
}

async function selectLayoutViaSettings(page, layoutId) {
  await page.getByTestId('nav-settings').click();
  await page.waitForTimeout(400);
  await page.getByTestId('settings-tab-layouts').click();
  await page.waitForSelector('[data-testid="settings-layouts-panel"]', { timeout: 10_000 });
  await page.getByTestId(`layout-card-${layoutId}`).click();
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

const THEME_LABEL = {
  'gold-dark': /Gold Dark/i,
  slate: /Slate Pro/i,
  ember: /Ember/i,
  okx: /OKX/i,
  win98: /Windows 98/i,
  glass: /Liquid Glass/i,
};

async function setThemeViaSettings(page, themeId) {
  await page.getByTestId('nav-settings').click();
  await page.waitForTimeout(300);
  await page.getByTestId('settings-tab-general').click().catch(() => undefined);
  await page.waitForTimeout(250);
  const label = THEME_LABEL[themeId];
  if (!label) throw new Error(`unknown theme ${themeId}`);
  await page.getByRole('button', { name: label }).click({ timeout: 10_000 });
  await page.waitForFunction(
    (id) => document.documentElement.dataset.theme === id,
    themeId,
    { timeout: 10_000 },
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

async function openDashboard(page) {
  await selectLayoutViaSettings(page, 'gold-dashboard');
  for (let i = 0; i < 2; i += 1) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  const dashNav = page.getByTestId('nav-dashboard');
  if (await dashNav.count()) {
    await dashNav.click();
  } else {
    await page.getByTestId('nav-journal').click().catch(() => undefined);
    await selectLayoutViaSettings(page, 'gold-dashboard');
    await page.getByTestId('nav-dashboard').click();
  }
  await page.waitForSelector('[data-testid="gold-dashboard-view"]', { timeout: 30_000 });
  await page.waitForTimeout(900);
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: false });
  console.log('wrote', file);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });

  await ensureUnlocked(page);
  const trades = loadSeedTrades();
  if (trades.length) await injectTradesNoReload(page, trades);
  await openDashboard(page);

  for (const theme of THEMES) {
    await setThemeViaSettings(page, theme.id);
    await page.waitForSelector('[data-testid="gold-dashboard-view"]', { timeout: 15_000 });
    await page.waitForTimeout(700);
    await shot(page, theme.file);
  }

  await browser.close();
  console.log('done', THEMES.length, 'theme shots →', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
