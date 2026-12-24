import { describe, expect, it } from 'vitest';
import { filterLedger, formatTokenAmount, ledgerEntriesFromUpdates } from '@/hlLedger';

const WALLET = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('hyperliquid ledger filters', () => {
  const entries = ledgerEntriesFromUpdates(
    [
      { time: 3, hash: 'a', delta: { type: 'deposit', usdc: '100' } },
      { time: 2, hash: 'b', delta: { type: 'withdraw', usdc: '40' } },
      { time: 4, hash: 'c', delta: { type: 'accountClassTransfer', usdc: '15', toPerp: true } },
      { time: 1, hash: 'd', delta: { type: 'accountClassTransfer', usdc: '7', toPerp: false } },
      {
        time: 6,
        hash: 'f',
        delta: {
          type: 'send',
          user: '0x1111111111111111111111111111111111111111',
          destination: WALLET,
          token: 'HYPE',
          amount: '106178.4',
          sourceDex: 'spot',
          destinationDex: 'spot',
        },
      },
      {
        time: 7,
        hash: 'g',
        delta: { type: 'cStakingTransfer', token: 'HYPE', amount: '106178', isDeposit: true },
      },
    ],
    WALLET,
  );

  it('shows token, direction and counterparty instead of a generic transfer', () => {
    const staking = entries.find((entry) => entry.hash === 'g');
    const incoming = entries.find((entry) => entry.hash === 'f');
    expect(staking).toMatchObject({
      title: 'c Staking Transfer',
      token: 'HYPE',
      amount: 106178,
      detail: 'to staking',
    });
    expect(incoming).toMatchObject({
      title: 'Transfer in',
      token: 'HYPE',
      amount: 106178.4,
      detail: 'from 0x1111…1111',
    });
    expect(formatTokenAmount(106178.4)).toBe('106.178K');
    expect(entries.find((entry) => entry.hash === 'c')?.title).toBe('Spot → Perp');
    expect(entries.find((entry) => entry.hash === 'b')).toMatchObject({
      title: 'Withdrawal',
      direction: 'out',
      amount: 40,
    });
  });

  it('filters deposits, withdrawals and spot/perp moves', () => {
    expect(filterLedger(entries, 'deposit').map((entry) => entry.hash)).toEqual(['a']);
    expect(filterLedger(entries, 'withdraw').map((entry) => entry.hash)).toEqual(['b']);
    expect(filterLedger(entries, 'spotToPerp').map((entry) => entry.hash)).toEqual(['c']);
    expect(filterLedger(entries, 'perpToSpot').map((entry) => entry.hash)).toEqual(['d']);
    expect(filterLedger(entries, 'all').some((entry) => entry.title === 'Deposit')).toBe(true);
  });
});
