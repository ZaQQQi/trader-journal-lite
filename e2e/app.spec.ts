import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  E2E_PASS,
  clickNav,
  fillBasicTrade,
  lockProfile,
  loginProfile,
  mockNetworkApis,
  openJournalNewTrade,
  readRuntime,
  registerProfile,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test('temp data dir is isolated from live paths', async () => {
  const runtime = readRuntime();
  expect(runtime.port).not.toBe(5173);
  expect(runtime.port).not.toBe(5175);
  expect(runtime.appDir.toLowerCase()).toContain('tj-e2e-');
  expect(fs.existsSync(runtime.dataDir)).toBe(true);
});

test('dist/index.html has no baked __JOURNAL_BOOTSTRAP__', async () => {
  const distHtml = fs.readFileSync(path.join(process.cwd(), 'dist', 'index.html'), 'utf8');
  expect(distHtml).not.toMatch(/__JOURNAL_BOOTSTRAP__/);
});

test.describe('authenticated flows', () => {
  test.describe.configure({ mode: 'serial' });

  let page: Page;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await mockNetworkApis(page);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test('register, shell visible, lock and re-login', async () => {
    await registerProfile(page);
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('nav-journal')).toBeVisible();

    await lockProfile(page);
    await loginProfile(page);
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
    const text = await page.getByTestId('app-shell').innerText();
    expect(text.length).toBeGreaterThan(20);
  });

  test('wrong password shows error without crash', async () => {
    await lockProfile(page);
    await loginProfile(page, 'WrongPassword99');
    await expect(page.getByTestId('auth-error')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('app-shell')).toHaveCount(0);
    await loginProfile(page, E2E_PASS);
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
  });

  test('trade Long: margin×leverage → position value + auto size; edit; delete', async () => {
    await openJournalNewTrade(page);
    await fillBasicTrade(page, {
      asset: 'BTC',
      side: 'long',
      entry: 100_000,
      margin: 1000,
      leverage: 10,
    });

    await expect(page.getByTestId('trade-position-value')).toHaveValue(/10[\s\u00a0]?000/);
    await expect
      .poll(async () => page.getByTestId('trade-size').inputValue())
      .toMatch(/^0[,.]?1/);

    await page.getByTestId('trade-submit').click();
    await expect(page.getByTestId('trade-row-BTC')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('trade-edit-BTC').click();
    await expect(page.getByTestId('trade-asset')).toHaveValue('BTC');
    await page.getByTestId('trade-margin').fill('2000');
    await page.getByTestId('trade-submit').click();
    await expect(page.getByTestId('trade-row-BTC')).toBeVisible();

    await page.getByTestId('trade-delete-BTC').click();
    await expect(page.getByTestId('trade-row-BTC')).toHaveCount(0, { timeout: 10_000 });
  });

  test('risk calculator: 5000 / 2% / 82000→80000 → $100 / 0.05; stop above warns', async () => {
    await openJournalNewTrade(page);
    await page.getByTestId('trade-asset').fill('ETH');
    await page.getByTestId('trade-side-long').click();
    await page.getByTestId('trade-entry-price').fill('82000');

    await page.getByTestId('risk-deposit').fill('5000');
    await page.getByTestId('risk-percent').fill('2');
    await page.getByTestId('risk-stop').fill('80000');

    await expect(page.getByTestId('risk-amount')).toContainText(/100/);
    await expect(page.getByTestId('risk-size')).toContainText(/0[,.]05/);

    await page.getByTestId('risk-stop').fill('85000');
    await expect(page.getByTestId('risk-warning')).toBeVisible();
    await page.getByTestId('trade-cancel').click();
  });

  test('attachment PNG uploads and survives reopen without 401', async () => {
    const attachmentStatuses: number[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/api/trade-attachments')) {
        attachmentStatuses.push(res.status());
      }
    });

    await openJournalNewTrade(page);
    await fillBasicTrade(page, {
      asset: 'SOL',
      side: 'long',
      entry: 150,
      margin: 100,
      leverage: 5,
    });

    const fixture = path.join(process.cwd(), 'e2e', 'fixtures', 'sample.png');
    await page.getByTestId('trade-attachment-input').setInputFiles(fixture);
    await expect(page.getByTestId('trade-attachment-thumb')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('trade-submit').click();
    await expect(page.getByTestId('trade-row-SOL')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('trade-edit-SOL').click();
    await expect(page.getByTestId('trade-attachment-thumb')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('trade-attachment-img')).toBeVisible();

    expect(attachmentStatuses.some((s) => s === 401)).toBe(false);
    await page.getByRole('button', { name: /отмена|cancel/i }).click();
  });

  test('analytics shows metrics for closed trades', async () => {
    await openJournalNewTrade(page);
    await fillBasicTrade(page, {
      asset: 'AAA',
      side: 'long',
      entry: 100,
      margin: 500,
      leverage: 2,
    });
    await page.getByTestId('trade-exit-price').fill('110');
    await page.getByTestId('trade-submit').click();
    // Closed trades sit under the «Закрытые» filter (default is open-only).
    await page.getByRole('button', { name: /Закрытые|Closed/i }).click();
    await expect(page.getByTestId('trade-row-AAA')).toBeVisible({ timeout: 15_000 });

    await clickNav(page, 'analytics');
    await expect(page.getByTestId('analytics-view')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('analytics-view')).toContainText(/\$|PnL|ожида|Expect|закрыт|closed/i);
  });

  test('portfolio + on-chain panel open with mocked RPC', async () => {
    await clickNav(page, 'portfolio');
    await expect(page.getByTestId('portfolio-onchain')).toBeVisible({ timeout: 15_000 });
  });

  test('exchange import nav opens Pro feature gate in Lite', async () => {
    await clickNav(page, 'exchangeImport');
    await expect(page.getByTestId('pro-feature-gate')).toBeVisible({ timeout: 15_000 });
  });

  test('goals limit shows warning in trade form; CSV export downloads', async () => {
    await clickNav(page, 'settings');
    await page.getByTestId('settings-tab-goals').click();
    await expect(page.getByTestId('settings-goals-tab')).toBeVisible();
    // Max 1 trade/day. Goals count entry dates on Europe/Minsk; TradeForm defaults to UTC
    // YYYY-MM-DD, so after 21:00 UTC the attachment SOL may already be "yesterday".
    await page.getByTestId('goals-max-trades').fill('1');
    await page.getByTestId('goals-max-trades').blur();
    await page.keyboard.press('Escape');

    const minskToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Minsk',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    await openJournalNewTrade(page);
    await fillBasicTrade(page, {
      asset: 'GOAL',
      side: 'long',
      entry: 10,
      margin: 50,
      leverage: 2,
    });
    await page.getByTestId('trade-entry-date').fill(minskToday);
    await page.getByTestId('trade-submit').click();
    await expect(page.getByTestId('trade-row-GOAL')).toBeVisible({ timeout: 15_000 });

    await openJournalNewTrade(page);
    await expect(page.getByTestId('trade-limit-warning')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('trade-limit-warning')).toContainText(/лимит|limit|максимум|max/i);
    // Still can interact — not blocked.
    await expect(page.getByTestId('trade-submit')).toBeEnabled();
    await page.getByTestId('trade-cancel').click();

    await clickNav(page, 'journal');
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('journal-export').click();
    await expect(page.getByTestId('journal-export-modal')).toBeVisible();
    await page.getByTestId('export-csv-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  });

  test('settings tabs stay single-line without overlap at 600px', async () => {
    await page.setViewportSize({ width: 600, height: 800 });
    await clickNav(page, 'settings');
    const tabsNav = page.getByTestId('settings-tabs');
    await expect(tabsNav).toBeVisible();

    const tabIds = [
      'general',
      'journal',
      'layouts',
      'goals',
      'telegram',
      'pin',
      'security',
      'developer',
    ] as const;
    const boxes: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
    for (const id of tabIds) {
      const tab = page.getByTestId(`settings-tab-${id}`);
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box, `missing box for ${id}`).toBeTruthy();
      boxes.push({ id, x: box!.x, y: box!.y, width: box!.width, height: box!.height });
      // One visual line: tab height stays compact (icon+label side by side).
      expect(box!.height, `${id} wrapped to multiple lines`).toBeLessThan(48);
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapX && overlapY, `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }

    await page.getByTestId('settings-tab-developer').click();
    await expect(page.getByTestId('settings-tab-developer')).toHaveClass(/bg-accent/);
    await expect(page.getByText('On-chain RPC').first()).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
  });

  test('settings tabs all fully visible at 1280px without horizontal scroll', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await clickNav(page, 'settings');
    // English labels are often longer — switch locale in UI (no reload / lock).
    await page.getByTestId('settings-tab-general').click();
    await page.getByRole('button', { name: /English|Английский|EN/i }).click();
    const modal = page.getByTestId('settings-modal');
    const tabsNav = page.getByTestId('settings-tabs');
    await expect(modal).toBeVisible();
    await expect(tabsNav).toBeVisible();
    await expect(page.getByTestId('settings-tab-goals')).toContainText(/Goals/i);

    const modalBox = await modal.boundingBox();
    expect(modalBox).toBeTruthy();
    expect(modalBox!.width).toBeGreaterThanOrEqual(900);

    const overflow = await tabsNav.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(
      overflow.scrollWidth,
      'tabs should fit without horizontal scroll at ≥1000px modal',
    ).toBeLessThanOrEqual(overflow.clientWidth + 2);

    const tabIds = [
      'general',
      'journal',
      'layouts',
      'goals',
      'telegram',
      'pin',
      'security',
      'developer',
    ] as const;
    const boxes: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
    for (const id of tabIds) {
      const tab = page.getByTestId(`settings-tab-${id}`);
      const box = await tab.boundingBox();
      expect(box, `missing box for ${id}`).toBeTruthy();
      boxes.push({ id, x: box!.x, y: box!.y, width: box!.width, height: box!.height });
      expect(box!.height, `${id} wrapped`).toBeLessThan(48);
      // Fully inside the modal horizontally.
      expect(box!.x).toBeGreaterThanOrEqual(modalBox!.x - 1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(modalBox!.x + modalBox!.width + 1);
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapX && overlapY, `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }

    await page.keyboard.press('Escape');
  });

  test('layouts: switch all 5 on journal, persist after re-login, other sections stay classic', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // Previous 1280px settings test may have left locale=en; restore Russian for UI + shots.
    await clickNav(page, 'settings');
    await page.getByTestId('settings-tab-general').click();
    await page.getByRole('button', { name: 'Русский', exact: true }).click();
    await page.keyboard.press('Escape');
    await clickNav(page, 'journal');

    const ids = ['classic', 'pult', 'risk', 'feed', 'terminal'] as const;
    const shotFiles: Record<string, string> = {
      pult: 'docs/mockups/1-pult.jpg',
      risk: 'docs/mockups/2-risk.jpg',
      feed: 'docs/mockups/3-feed.jpg',
      terminal: 'docs/mockups/4-terminal.jpg',
    };
    for (const id of ids) {
      await clickNav(page, 'settings');
      await page.getByTestId('settings-tab-layouts').click();
      await expect(page.getByTestId('settings-layouts-panel')).toBeVisible();
      await page.getByTestId(`layout-card-${id}`).click();
      await page.keyboard.press('Escape');
      await clickNav(page, 'journal');
      await expect(page.getByTestId('journal-layout')).toHaveAttribute('data-layout', id, {
        timeout: 20_000,
      });
      await expect(page.getByTestId('app-shell')).toBeVisible();
      if (id === 'pult') {
        await expect(page.getByTestId('pult-winrate')).toBeVisible();
        await expect(page.getByTestId('pult-loss-limit')).toBeVisible();
      }
      if (id === 'risk') {
        await expect(page.getByTestId('risk-side-panel')).toBeVisible();
        await expect(page.getByTestId('leverage-gauge')).toBeVisible();
        await expect(page.getByTestId('funding-next')).toBeVisible();
        await expect(page.getByTestId('risk-panel-divider').first()).toBeVisible();
        await expect(page.getByTestId('risk-liq-col-header')).toBeVisible();
      }
      if (id === 'feed') await expect(page.getByTestId('day-feed')).toBeVisible();
      if (id === 'terminal') await expect(page.getByTestId('grouped-table')).toBeVisible();
      const shot = shotFiles[id];
      if (process.env.TJ_LAYOUT_SHOTS === '1' && shot) {
        await page.screenshot({ path: shot, type: 'jpeg', quality: 82 });
      }
    }

    await clickNav(page, 'settings');
    await page.getByTestId('settings-tab-layouts').click();
    await page.getByTestId('layout-card-pult').click();
    await page.keyboard.press('Escape');

    await lockProfile(page);
    await loginProfile(page);
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
    await clickNav(page, 'journal');
    await expect(page.getByTestId('journal-layout')).toHaveAttribute('data-layout', 'pult');

    await clickNav(page, 'portfolio');
    await expect(page.getByTestId('section-layout-portfolio')).toHaveAttribute(
      'data-layout-fallback',
      '1',
    );
    await expect(page.getByTestId('app-shell')).toBeVisible();
    const text = await page.getByTestId('app-shell').innerText();
    expect(text.length).toBeGreaterThan(20);

    await clickNav(page, 'analytics');
    await expect(page.getByTestId('section-layout-analytics')).toHaveAttribute(
      'data-layout-fallback',
      '1',
    );
    await expect(page.getByTestId('app-shell')).toBeVisible();

    await clickNav(page, 'settings');
    await page.getByTestId('settings-tab-layouts').click();
    await page.getByTestId('layout-reset-classic').click();
    await page.keyboard.press('Escape');
    await clickNav(page, 'journal');
    await expect(page.getByTestId('journal-layout')).toHaveAttribute('data-layout', 'classic');
  });

  test('short viewports: lock visible; last trade row reachable by scroll', async () => {
    // Prior goals test set maxTradesPerDay=1 — clear so we can seed rows.
    await clickNav(page, 'settings');
    await page.getByTestId('settings-tab-goals').click();
    await page.getByTestId('goals-max-trades').fill('');
    await page.getByTestId('goals-max-trades').blur();
    await page.keyboard.press('Escape');

    const seedAssets = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12'];
    for (const asset of seedAssets) {
      if ((await page.getByTestId(`trade-row-${asset}`).count()) > 0) continue;
      await openJournalNewTrade(page);
      await fillBasicTrade(page, {
        asset,
        side: 'long',
        entry: 50_000 + seedAssets.indexOf(asset),
        margin: 100,
        leverage: 5,
      });
      await page.getByTestId('trade-submit').click();
      await expect(page.getByTestId(`trade-row-${asset}`)).toBeVisible({ timeout: 15_000 });
    }
    const lastAsset = seedAssets[seedAssets.length - 1]!;

    for (const size of [
      { width: 1024, height: 555 },
      { width: 1280, height: 720 },
    ] as const) {
      await page.setViewportSize(size);
      await clickNav(page, 'journal');

      const shell = page.getByTestId('app-shell');
      await expect(shell).toBeVisible();
      const shellBox = await shell.boundingBox();
      expect(shellBox, `shell box @${size.width}x${size.height}`).toBeTruthy();
      expect(shellBox!.height, 'shell must not exceed viewport height').toBeLessThanOrEqual(
        size.height + 1,
      );

      const lock = page.getByTestId('nav-lock');
      await expect(lock).toBeVisible();
      const lockBox = await lock.boundingBox();
      expect(lockBox, 'lock button box').toBeTruthy();
      expect(lockBox!.y + lockBox!.height).toBeLessThanOrEqual(size.height + 1);
      expect(lockBox!.y).toBeGreaterThanOrEqual(0);

      const lastRow = page.getByTestId(`trade-row-${lastAsset}`);
      await lastRow.scrollIntoViewIfNeeded();
      await expect(lastRow).toBeInViewport();

      const noPageScroll = await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollHeight <= window.innerHeight + 2 && root.scrollTop === 0;
      });
      expect(noPageScroll, 'document must not page-scroll; panes scroll instead').toBe(true);
    }
  });
});
