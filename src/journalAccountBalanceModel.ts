import type { AsterPublicBalance } from '@/asterTapi';
import type { AsterWalletPosition } from '@/asterApi';
import type { HlAccountSummary } from '@/hyperliquidApi';

export type JournalBalanceVenue = 'hyperliquid' | 'aster';

/** One account-balance card (Hyper or Aster) in «Баланс счетов». */
export type JournalSpotBalanceRow = {
  asset: string;
  qty: number;
  usdValue: number;
};

export type JournalAccountBalanceRow = {
  address: string;
  name: string;
  venue: JournalBalanceVenue;
  summary: HlAccountSummary;
  spotUsd: number;
  /** Per-asset spot from HL snapshot (when available). */
  spotBalances?: JournalSpotBalanceRow[];
  /** Aster fetch failed — show «нет данных», keep Hyper cards intact. */
  unavailable?: boolean;
};

export type JournalAccountBalanceTotals = {
  accountValue: number;
  spotUsd: number;
  perpUpnl: number;
  withdrawable: number;
  marginUsed: number;
  walletCount: number;
};

/** Map Aster public balance snapshot → same summary fields as Hyper. */
export function summarizeAsterPublicBalance(snap: AsterPublicBalance): {
  summary: HlAccountSummary;
  spotUsd: number;
} {
  const perpUpnl = snap.positions.reduce((sum, pos) => sum + (pos.unrealizedPnl || 0), 0);
  const marginUsed = snap.positions.reduce((sum, pos) => sum + (pos.marginUsed || 0), 0);
  const spotUsd = 0;
  const accountValue = Number.isFinite(snap.perpWalletUsd) ? snap.perpWalletUsd : 0;
  const totalEquity = accountValue;
  const withdrawable = Math.max(0, accountValue - marginUsed);
  return {
    spotUsd,
    summary: {
      totalEquity,
      accountValue,
      dexAccountValue: 0,
      marginUsed,
      withdrawable,
      spotUsd,
      perpUpnl,
    },
  };
}

export function asterBalanceRowFromPublic(
  snap: AsterPublicBalance,
  name: string,
): JournalAccountBalanceRow {
  if (snap.accountPrivacy === 'enabled') {
    return {
      address: snap.address.toLowerCase(),
      name,
      venue: 'aster',
      spotUsd: 0,
      summary: {
        totalEquity: 0,
        accountValue: 0,
        dexAccountValue: 0,
        marginUsed: 0,
        withdrawable: 0,
        spotUsd: 0,
        perpUpnl: 0,
      },
      unavailable: true,
    };
  }
  const mapped = summarizeAsterPublicBalance(snap);
  return {
    address: snap.address.toLowerCase(),
    name,
    venue: 'aster',
    spotUsd: mapped.spotUsd,
    summary: mapped.summary,
  };
}

export function asterUnavailableBalanceRow(
  address: string,
  name: string,
): JournalAccountBalanceRow {
  return {
    address: address.trim().toLowerCase(),
    name,
    venue: 'aster',
    spotUsd: 0,
    summary: {
      totalEquity: 0,
      accountValue: 0,
      dexAccountValue: 0,
      marginUsed: 0,
      withdrawable: 0,
      spotUsd: 0,
      perpUpnl: 0,
    },
    unavailable: true,
  };
}

export function sumJournalAccountBalances(
  rows: JournalAccountBalanceRow[],
): JournalAccountBalanceTotals {
  return rows.reduce(
    (acc, row) => {
      if (row.unavailable) {
        return { ...acc, walletCount: acc.walletCount + 1 };
      }
      return {
        accountValue: acc.accountValue + row.summary.totalEquity,
        spotUsd: acc.spotUsd + row.spotUsd,
        perpUpnl: acc.perpUpnl + row.summary.perpUpnl,
        withdrawable: acc.withdrawable + row.summary.withdrawable,
        marginUsed: acc.marginUsed + row.summary.marginUsed,
        walletCount: acc.walletCount + 1,
      };
    },
    {
      accountValue: 0,
      spotUsd: 0,
      perpUpnl: 0,
      withdrawable: 0,
      marginUsed: 0,
      walletCount: 0,
    },
  );
}

/** Positions uPnL for regression vs balance total (same mock tick). */
export function sumPositionsUpnl(input: {
  hl: Array<{ unrealizedPnl: number }>;
  aster: Array<{ unrealizedPnl: number }>;
}): number {
  const hl = input.hl.reduce((s, p) => s + (p.unrealizedPnl || 0), 0);
  const aster = input.aster.reduce((s, p) => s + (p.unrealizedPnl || 0), 0);
  return hl + aster;
}

/**
 * Build Aster balance rows for Connected DEX addresses only.
 * Watch / unlinked addresses must not be passed in `asterAddresses`.
 */
export function buildAsterBalanceRows(input: {
  asterAddresses: string[];
  snapshotsByAddress: Map<string, AsterPublicBalance | 'error'>;
  nameFor: (address: string) => string;
}): JournalAccountBalanceRow[] {
  const out: JournalAccountBalanceRow[] = [];
  for (const raw of input.asterAddresses) {
    const address = raw.trim().toLowerCase();
    if (!address) continue;
    const snap = input.snapshotsByAddress.get(address);
    if (snap === 'error' || snap == null) {
      out.push(asterUnavailableBalanceRow(address, input.nameFor(address)));
      continue;
    }
    out.push(asterBalanceRowFromPublic(snap, input.nameFor(address)));
  }
  return out;
}

export function mergeHyperAndAsterBalances(
  hyper: JournalAccountBalanceRow[],
  aster: JournalAccountBalanceRow[],
): JournalAccountBalanceRow[] {
  return [...hyper, ...aster];
}

/** Helper for tests: AsterPublicBalance from positions + wallet USD. */
export function mockAsterPublicBalance(
  address: string,
  positions: AsterWalletPosition[],
  perpWalletUsd: number,
): AsterPublicBalance {
  return {
    address: address.toLowerCase(),
    accountPrivacy: 'disabled',
    perpWalletUsd,
    positions,
  };
}
