/**
 * Gold Dashboard Chart block — grid 1/2/4 @ 1280 / 1440 / 1920.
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
const user = `gdcg${Date.now().toString(36)}`;
const pass = 'GoldChartGrid1!';
const email = `${user}@example.test`;

const WIDTHS = [1280, 1440, 1920];
const GRIDS = [1, 2, 4];

fs.mkdirSync(outDir, { recursive: true });

function loadSeedTrades() {
  const seedPath = path.join(appDir, 'app-data', 'trades.json');
  if (fs.existsSync(seedPath)) return JSON.parse(fs.readFileSync(seedPath, 'utf8'));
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

async function setThemeGold(page) {
  await page.getByTestId('nav-settings').click();
  await page.waitForTimeout(250);
  await page.getByTestId('settings-tab-general').click().catch(() => undefined);
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: /Gold Dark/i }).click({ timeout: 10_000 });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'gold-dark', null, {
    timeout: 10_000,
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

async function openDashboard(page) {
  await selectLayoutViaSettings(page, 'gold-dashboard');
  for (let i = 0; i < 2; i += 1) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  const dashNav = page.getByTestId('nav-dashboard');
  if (await dashNav.count()) await dashNav.click();
  else {
    await page.getByTestId('nav-journal').click().catch(() => undefined);
    await selectLayoutViaSettings(page, 'gold-dashboard');
    await page.getByTestId('nav-dashboard').click();
  }
  await page.waitForSelector('[data-testid="gold-dashboard-view"]', { timeout: 30_000 });
  await page.waitForTimeout(800);
}

async function ensureChartEnabled(page) {
  const pane = page.getByTestId('gold-dash-chart-pane-0');
  if (await pane.count()) return;
  await page.getByRole('button', { name: /Настроить|Configure/i }).click();
  await page.waitForSelector('[data-testid="gold-dash-configure-modal"]', { timeout: 10_000 });
  const modal = page.getByTestId('gold-dash-configure-modal');
  const chartRow = modal.getByText(/График|Chart/i).first();
  await chartRow.click().catch(() => undefined);
  await page.getByRole('button', { name: /Сохранить|Save|Готово|Done|Закрыть|Close/i }).first().click().catch(async () => {
    await page.keyboard.press('Escape');
  });
  await page.waitForTimeout(600);
}

async function setChartGrid(page, grid) {
  const group = page.getByRole('group', { name: /Сетка графиков|Chart grid/i });
  const buttons = group.locator('button');
  const idx = grid === 1 ? 0 : grid === 2 ? 1 : 2;
  await buttons.nth(idx).click();
  await page.waitForTimeout(900);
  await page.waitForSelector(`[data-testid="gold-dash-chart-pane-0"]`, { timeout: 10_000 });
  if (grid >= 2) {
    await page.waitForSelector(`[data-testid="gold-dash-chart-pane-1"]`, { timeout: 10_000 });
  }
  if (grid === 4) {
    await page.waitForSelector(`[data-testid="gold-dash-chart-pane-3"]`, { timeout: 10_000 });
  }
}

async function diversifyAssets(page, grid) {
  const assets = ['BTC', 'ETH', 'SOL', 'HYPE'];
  for (let i = 0; i < grid; i += 1) {
    const pane = page.getByTestId(`gold-dash-chart-pane-${i}`);
    const picker = pane.locator('button').first();
    await picker.click();
    await page.waitForTimeout(200);
    const option = page.getByRole('button', { name: new RegExp(`^${assets[i]}$`, 'i') }).first();
    if (await option.count()) await option.click().catch(() => undefined);
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
  }
}

async function scrollChartIntoView(page) {
  const pane = page.getByTestId('gold-dash-chart-pane-0');
  await pane.scrollIntoViewIfNeeded().catch(() => undefined);
  await page.waitForTimeout(400);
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
  await setThemeGold(page);
  await openDashboard(page);
  await ensureChartEnabled(page);

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: Math.round(width * 0.625) });
    await page.waitForTimeout(400);
    for (const grid of GRIDS) {
      await setChartGrid(page, grid);
      await diversifyAssets(page, grid);
      await scrollChartIntoView(page);
      await page.waitForTimeout(1200);
      await shot(page, `gold-dash__chart-grid${grid}-${width}.png`);
    }
  }

  await browser.close();
  console.log('done chart-grid shots →', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
