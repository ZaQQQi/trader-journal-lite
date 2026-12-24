import { describe, expect, it } from 'vitest';
import {
  accountResultPnl,
  filterCashflowRows,
  summarizeCashflow,
  type CashflowRow,
} from '@/cashflowTypes';

function row(partial: Partial<CashflowRow> & Pick<CashflowRow, 'kind' | 'amount'>): CashflowRow {
  return {
    id: partial.id ?? Math.random().toString(36),
    time: partial.time ?? Date.now(),
    venue: partial.venue ?? 'hyperliquid',
    wallet: partial.wallet ?? '0xabc',
    walletLabel: partial.walletLabel ?? 'W',
    kind: partial.kind,
    direction: partial.direction ?? (partial.kind === 'realizedPnl' ? 'pnl' : 'in'),
    title: partial.title ?? 'x',
    asset: partial.asset ?? 'USDC',
    amount: partial.amount,
  };
}

describe('cashflow summarize/filter', () => {
  it('summarizes capital and realized pnl', () => {
    const summary = summarizeCashflow([
      row({ kind: 'deposit', direction: 'in', amount: 1000 }),
      row({ kind: 'withdraw', direction: 'out', amount: 200 }),
      row({ kind: 'realizedPnl', amount: -50 }),
      row({ kind: 'realizedPnl', amount: 30 }),
    ]);
    expect(summary.deposits).toBe(1000);
    expect(summary.withdrawals).toBe(200);
    expect(summary.netCapital).toBe(800);
    expect(summary.realizedPnl).toBe(-20);
    expect(summary.netTotal).toBe(780);
    expect(summary.lossCount).toBe(1);
    expect(summary.profitCount).toBe(1);
    expect(summary.otherTokens).toEqual([]);
  });

  it('keeps non-stable tokens out of USD deposit totals', () => {
    const summary = summarizeCashflow([
      row({ kind: 'deposit', direction: 'in', amount: 100, asset: 'USDC' }),
      row({ kind: 'transfer', direction: 'in', amount: 20034, asset: 'MAX' }),
    ]);
    expect(summary.deposits).toBe(100);
    expect(summary.otherTokens).toEqual([
      { asset: 'MAX', inAmount: 20034, outAmount: 0 },
    ]);
  });

  it('filters losses and profits', () => {
    const rows = [
      row({ kind: 'deposit', direction: 'in', amount: 10 }),
      row({ kind: 'realizedPnl', amount: -5 }),
      row({ kind: 'realizedPnl', amount: 8 }),
    ];
    const losses = filterCashflowRows(rows, { kind: 'losses' });
    expect(losses).toHaveLength(1);
    expect(losses[0]?.amount).toBe(-5);
    const profits = filterCashflowRows(rows, { kind: 'profits' });
    expect(profits).toHaveLength(1);
    expect(profits[0]?.amount).toBe(8);
  });

  it('accountResultPnl = live equity − net capital (open + closed)', () => {
    // Deposited 1272 net, equity now 1072 → account down ~200
    expect(accountResultPnl(1072, 1272)).toBe(-200);
    expect(accountResultPnl(1500, 1272)).toBe(228);
    expect(accountResultPnl(0, 0)).toBe(0);
  });
});
