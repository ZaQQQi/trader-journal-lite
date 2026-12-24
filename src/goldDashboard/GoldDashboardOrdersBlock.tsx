import { useEffect, useMemo, useState } from 'react';
import { useWalletOrders } from '@/useWalletOrders';
import { lookupLivePrice } from '@/exchangePrices';
import { postHyperliquidInfo } from '@/hyperliquidApi';
import { usePreferences } from '@/PreferencesContext';
import type { WalletOrderRow } from '@/walletOrderTypes';
import { normalizeHlAssetKey } from '@/tradeFeeFunding';

type Props = {
  prices: Map<string, number>;
};

function isTpSlOrder(row: WalletOrderRow): boolean {
  const t = row.orderType.toLowerCase();
  return (
    row.reduceOnly ||
    t.includes('take') ||
    t.includes('stop') ||
    t.includes('tp') ||
    t.includes('sl') ||
    t.includes('trigger')
  );
}

function sideLabel(row: WalletOrderRow, t: (key: string) => string): string {
  if (isTpSlOrder(row)) {
    // buy reduce-only closes short; sell reduce-only closes long
    if (row.side === 'buy') return t('layouts.dashOrderCloseShort');
    return t('layouts.dashOrderCloseLong');
  }
  return row.side === 'buy' ? t('layouts.dashOrderBuy') : t('layouts.dashOrderSell');
}

function sizeLabel(row: WalletOrderRow, t: (key: string) => string): string {
  if (row.size > 0) {
    return row.size.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  if (isTpSlOrder(row) || row.reduceOnly) {
    return t('layouts.dashOrderFullPosition');
  }
  return '0';
}

function xyzMidKey(asset: string): string {
  const base = normalizeHlAssetKey(asset) || asset.trim().toUpperCase();
  const mapped = base === 'WTIOIL' ? 'CL' : base;
  return `xyz:${mapped}`;
}

async function fetchOrderMarks(assets: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (assets.length === 0) return out;
  try {
    const [main, xyz] = await Promise.all([
      postHyperliquidInfo<Record<string, string>>({ type: 'allMids' }),
      postHyperliquidInfo<Record<string, string>>({ type: 'allMids', dex: 'xyz' }),
    ]);
    for (const raw of assets) {
      const key = normalizeHlAssetKey(raw) || raw.trim().toUpperCase();
      const px =
        main[key] ??
        main[raw] ??
        xyz[xyzMidKey(key)] ??
        xyz[`xyz:${key}`] ??
        xyz[key];
      const n = px != null ? parseFloat(px) : NaN;
      if (Number.isFinite(n) && n > 0) {
        out.set(key, n);
        out.set(raw.trim().toUpperCase(), n);
        out.set(`hyperliquid:${key}`, n);
      }
    }
  } catch {
    /* keep empty */
  }
  return out;
}

function resolveMark(
  row: WalletOrderRow,
  prices: Map<string, number>,
  orderMarks: Map<string, number>,
): number | null {
  const assetKey = normalizeHlAssetKey(row.asset) || row.asset.trim().toUpperCase();
  const fromOrders =
    orderMarks.get(assetKey) ??
    orderMarks.get(row.asset.trim().toUpperCase()) ??
    orderMarks.get(`hyperliquid:${assetKey}`);
  if (typeof fromOrders === 'number' && fromOrders > 0) return fromOrders;

  const venue = row.venue === 'Aster' ? 'Aster' : 'Hyperliquid';
  const via =
    lookupLivePrice(prices, venue, row.asset) ??
    lookupLivePrice(prices, venue, assetKey) ??
    lookupLivePrice(prices, 'Hyperliquid', row.asset) ??
    lookupLivePrice(prices, 'Hyperliquid', assetKey) ??
    lookupLivePrice(prices, row.venue, row.asset);
  if (typeof via === 'number' && via > 0) return via;

  for (const [k, v] of prices) {
    if (typeof v !== 'number' || v <= 0) continue;
    const tail = k.includes(':') ? k.slice(k.lastIndexOf(':') + 1) : k;
    if (normalizeHlAssetKey(tail) === assetKey || tail.toUpperCase() === row.asset.toUpperCase()) {
      return v;
    }
  }
  return null;
}

export default function GoldDashboardOrdersBlock({ prices }: Props) {
  const { t } = usePreferences();
  const { orders, loading, error, hasHl, hasAster } = useWalletOrders(true);
  const [orderMarks, setOrderMarks] = useState<Map<string, number>>(() => new Map());

  const rows = useMemo(() => orders.slice(0, 24), [orders]);
  const assetKey = useMemo(
    () =>
      [...new Set(rows.map((r) => normalizeHlAssetKey(r.asset) || r.asset.trim().toUpperCase()))]
        .filter(Boolean)
        .sort()
        .join(','),
    [rows],
  );

  useEffect(() => {
    if (!assetKey) {
      setOrderMarks(new Map());
      return;
    }
    let cancelled = false;
    void fetchOrderMarks(assetKey.split(',')).then((marks) => {
      if (!cancelled) setOrderMarks(marks);
    });
    return () => {
      cancelled = true;
    };
  }, [assetKey]);

  if (!hasHl && !hasAster) {
    return (
      <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashConnectWallet')}</p>
    );
  }
  if (loading && rows.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashLoading')}</p>;
  }
  if (error && rows.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashNoData')}</p>;
  }
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>;
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <table className="w-full text-left text-[11px]">
        <thead>
          <tr className="text-[10px] text-ink-500">
            <th className="pb-1">{t('layouts.dashAsset')}</th>
            <th className="pb-1">{t('layouts.dashSide')}</th>
            <th className="pb-1 text-right">{t('layouts.dashPrice')}</th>
            <th className="pb-1 text-right">{t('layouts.dashSize')}</th>
            <th className="pb-1 text-right">Δ%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const mark = resolveMark(row, prices, orderMarks);
            const limit = row.triggerPrice && row.triggerPrice > 0 ? row.triggerPrice : row.price;
            const dist =
              mark != null && limit > 0 && mark > 0 ? ((limit - mark) / mark) * 100 : null;
            const side = sideLabel(row, t);
            return (
              <tr key={row.id} className="border-t border-white/5">
                <td className="py-1 font-medium text-ink-100">
                  {row.asset}
                  <span className="ml-1 text-[9px] text-ink-500">{row.orderType}</span>
                </td>
                <td className={row.side === 'buy' ? 'text-success' : 'text-danger'}>{side}</td>
                <td className="py-1 text-right tabular-nums">
                  {limit > 0 ? limit.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'}
                </td>
                <td className="py-1 text-right tabular-nums">{sizeLabel(row, t)}</td>
                <td
                  className={`py-1 text-right tabular-nums ${
                    dist == null ? '' : dist >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {dist == null ? '—' : `${dist >= 0 ? '+' : ''}${dist.toFixed(2)}%`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
