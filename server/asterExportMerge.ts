/**
 * Merge public Aster tapi rows with signed V3 positionRisk for Telegram trades export.
 * Signed entry/size/leverage win; public mark/upnl overlay when present (same as UI).
 */
import type { TradesExportLiveRow } from './journalTradesExportBuild.ts';
import type { AsterSignedExportPosition } from './asterPositionRiskSigned.ts';

function rowKey(asset: string, side: string): string {
  return `${asset.replace(/^xyz:/i, '').toUpperCase()}|${side}`;
}

/**
 * Build Aster export rows: prefer signed positionRisk (avg entry), overlay public mark/upnl.
 * If signed fetch succeeded for this wallet, do not keep public-only entry=0 leftovers.
 */
export function mergeAsterPublicAndSignedForExport(
  publicRows: TradesExportLiveRow[],
  signed: AsterSignedExportPosition[],
  walletAddress: string,
): TradesExportLiveRow[] {
  const addr = walletAddress.trim().toLowerCase();
  const pubByKey = new Map<string, TradesExportLiveRow>();
  for (const row of publicRows) {
    pubByKey.set(rowKey(row.asset, row.side), row);
  }

  if (signed.length === 0) {
    return publicRows.map((r) => ({ ...r, walletAddress: addr, venue: 'Aster' }));
  }

  return signed.map((s) => {
    const pub = pubByKey.get(rowKey(s.asset, s.side));
    const mark =
      pub?.mark != null && Number.isFinite(pub.mark) && pub.mark > 0
        ? pub.mark
        : s.mark != null && Number.isFinite(s.mark) && s.mark > 0
          ? s.mark
          : null;
    const upnl =
      pub && Number.isFinite(pub.upnl) ? pub.upnl : Number.isFinite(s.upnl) ? s.upnl : 0;
    return {
      asset: s.asset,
      side: s.side,
      size: s.size,
      entry: s.entry,
      mark,
      upnl,
      leverage: s.leverage ?? pub?.leverage ?? null,
      venue: 'Aster',
      walletAddress: addr,
    };
  });
}
