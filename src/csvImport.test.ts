import { describe, expect, it } from 'vitest';
import { parseCsvTrades } from '@/csvImport';

describe('parseCsvTrades — journal template', () => {
  it('parses standard comma-separated row', () => {
    const csv = `asset,entryDate,entryPrice,size,side
BTC,2026-01-15,60000,0.01,long`;
    const result = parseCsvTrades(csv);
    expect(result.errors).toEqual([]);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.asset).toBe('BTC');
    expect(result.trades[0]?.entryPrice).toBe(60000);
    expect(result.trades[0]?.size).toBe(0.01);
    expect(result.openCount).toBe(1);
  });

  it('supports semicolon separator', () => {
    const csv = `asset;entryPrice;size
ETH;3200;1.5`;
    const result = parseCsvTrades(csv);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.asset).toBe('ETH');
  });

  it('recognizes Russian column headers', () => {
    const csv = `актив,цена входа,size,направление
SOL,145,25,long`;
    const result = parseCsvTrades(csv);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.asset).toBe('SOL');
    expect(result.trades[0]?.side).toBe('long');
  });

  it('derives size from margin and leverage', () => {
    const csv = `asset,entryPrice,margin,leverage
BTC,50000,100,10`;
    const result = parseCsvTrades(csv);
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]?.size).toBeGreaterThan(0);
    expect(result.trades[0]?.quoteVolume).toBe(1000);
  });

  it('parses closed trade with exit price', () => {
    const csv = `asset,entryPrice,size,exitPrice,fee
BTC,60000,0.01,61000,2`;
    const result = parseCsvTrades(csv);
    expect(result.closedCount).toBe(1);
    expect(result.trades[0]?.exitPrice).toBe(61000);
    expect(result.trades[0]?.fee).toBe(2);
  });

  it('reports error for empty file', () => {
    const result = parseCsvTrades('asset,entryPrice\n');
    expect(result.trades).toHaveLength(0);
    expect(result.errors[0]).toMatch(/пуст|заголовок/i);
  });
});

describe('parseCsvTrades — Hyperliquid export', () => {
  it('aggregates Hyperliquid fills into trades', () => {
    const csv = `time,coin,dir,px,sz,fee,closedPnl
01.01.2026 - 10:00:00,BTC,Open Long,100000,0.01,0.5,
02.01.2026 - 11:00:00,BTC,Close Long,101000,0.01,0.5,8`;
    const result = parseCsvTrades(csv);
    expect(result.errors.filter((e) => !e.includes('пропущ'))).toEqual([]);
    expect(result.trades.length).toBeGreaterThanOrEqual(1);
    expect(result.closedCount).toBeGreaterThanOrEqual(1);
    const closed = result.trades.find((t) => t.exitPrice != null);
    expect(closed?.asset).toBe('BTC');
    expect(closed?.venue.toLowerCase()).toContain('hyperliquid');
  });
});
