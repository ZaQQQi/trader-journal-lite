import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const send = vi.fn().mockResolvedValue({ ok: true });
vi.mock('./telegramBot.ts', () => ({ sendTelegramMessage: send }));
vi.mock('./telegramBotsDisk.ts', () => ({
  loadTelegramBotsFromDisk: () => [
    { id: 'bot-1', name: 'Test', botToken: 't', chatId: '1', createdAt: '' },
  ],
}));

describe('portfolioRiskEngine', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-portfolio-risk-'));

  beforeEach(() => {
    send.mockClear();
    process.env.TJ_APP_DIR = tmpData;
  });

  afterEach(() => {
    delete process.env.TJ_APP_DIR;
  });

  it('does not rewrite portfolio-risk.json when tick makes no cooldown or alert changes', async () => {
    vi.resetModules();
    const dataDir = path.join(tmpData, 'app-data');
    fs.mkdirSync(dataDir, { recursive: true });
    const configPath = path.join(dataDir, 'portfolio-risk.json');
    const body = `${JSON.stringify({
      enabled: false,
      botId: '',
      cooldownMinutes: 30,
      cooldownUntil: { leverage: '2030-01-01T00:00:00.000Z' },
    }, null, 2)}\n`;
    fs.writeFileSync(configPath, body, 'utf8');
    const before = fs.statSync(configPath).mtimeMs;
    const { runPortfolioRiskTick } = await import('./portfolioRiskEngine.ts');
    await runPortfolioRiskTick();
    const after = fs.statSync(configPath).mtimeMs;
    expect(after).toBe(before);
    expect(fs.readFileSync(configPath, 'utf8')).toBe(body);
  });

  it('sends telegram once per violation type when telemetry breaches thresholds', async () => {
    vi.resetModules();
    const dataDir = path.join(tmpData, 'app-data');
    fs.mkdirSync(dataDir, { recursive: true });
    const { writePortfolioRiskTelemetry } = await import('./portfolioRiskLive.ts');
    const { runPortfolioRiskTick } = await import('./portfolioRiskEngine.ts');
    const { writeFileAtomic } = await import('./atomicFile.ts');

    writeFileAtomic(
      path.join(dataDir, 'portfolio-risk.json'),
      `${JSON.stringify({
        maxTotalLeverage: 2,
        maxCoinConcentrationPct: 90,
        minLiquidationDistancePct: 1,
        dailyDrawdownValue: null,
        dailyDrawdownMode: 'usd',
        enabled: true,
        botId: 'bot-1',
        cooldownMinutes: 30,
        cooldownUntil: {},
      })}\n`,
    );

    writePortfolioRiskTelemetry({
      updatedAt: new Date().toISOString(),
      totalEquityUsd: 1000,
      totalNotionalUsd: 5000,
      effectiveLeverage: 5,
      totalUnrealizedPnlUsd: 0,
      dailyPnlUsd: 0,
      minLiquidationDistancePct: 20,
      coinConcentration: [{ asset: 'BTC', notionalUsd: 5000, pct: 100 }],
      positionsCount: 1,
      walletCount: 1,
    });

    await runPortfolioRiskTick();
    expect(send.mock.calls.length).toBeGreaterThanOrEqual(1);
    const afterFirst = send.mock.calls.length;
    await runPortfolioRiskTick();
    expect(send).toHaveBeenCalledTimes(afterFirst);
    for (const call of send.mock.calls) {
      expect(String(call[2])).not.toMatch(/0x[a-f0-9]{40}/i);
    }
  });
});