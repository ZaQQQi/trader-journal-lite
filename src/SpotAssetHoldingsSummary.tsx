import { useMemo } from 'react';
import { getAssetPrice } from '@/cryptoPrices';
import { formatDexWalletAddress } from '@/dexConnectedWallets';
import { usePreferences } from '@/PreferencesContext';
import {
  computeSpotHoldings,
  filterSpotHoldingGroupsForSummary,
  type SpotHoldingGroupRow,
} from '@/spotHoldings';
import {
  buildReconcileTransferDraft,
  reconcileSpotWithPortfolio,
  type SpotPortfolioReconcileRow,
} from '@/spotPortfolioReconcile';
import {
  STORAGE_TYPE_LABELS,
  storageLocationKey,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import {
  SPOT_DUST_EPS,
  formatSpotAmount,
  formatSpotPnl,
  formatSpotPct,
  formatMoney,
  formatPrice,
  pnlToneClass,
  type SpotPurchase,
  type SpotTransferInput,
} from '@/spotTypes';

type Props = {
  purchases: SpotPurchase[];
  holdings: CryptoHolding[];
  prices: Map<string, number>;
  storageTypeFilter?: StorageLocationType | '';
  locationFilter?: string;
  onDraftTransfer?: (draft: SpotTransferInput) => void;
};

function reconcileForRow(
  row: SpotHoldingGroupRow,
  reconcileRows: SpotPortfolioReconcileRow[],
): SpotPortfolioReconcileRow | undefined {
  const locKey = `${row.asset}|${storageLocationKey(row)}`;
  return reconcileRows.find((r) => r.key === locKey);
}

export default function SpotAssetHoldingsSummary({
  purchases,
  holdings,
  prices,
  storageTypeFilter = '',
  locationFilter = '',
  onDraftTransfer,
}: Props) {
  const { t } = usePreferences();
  const asset = purchases[0]?.asset;

  const { rows, total, reconcileRows } = useMemo(() => {
    if (!asset || purchases.length === 0) {
      return { rows: [] as SpotHoldingGroupRow[], total: undefined, reconcileRows: [] as SpotPortfolioReconcileRow[] };
    }
    const snap = computeSpotHoldings(
      purchases,
      (a) => getAssetPrice(prices, a),
      asset,
    );
    const rows = filterSpotHoldingGroupsForSummary(snap.groups, {
      storageType: storageTypeFilter,
      locationKey: locationFilter,
      hideZero: true,
    });
    const reconcileRows = holdings.length
      ? reconcileSpotWithPortfolio(purchases, holdings, asset)
      : [];
    return { rows, total: snap.assetTotal, reconcileRows };
  }, [purchases, prices, asset, storageTypeFilter, locationFilter, holdings]);

  if (!asset) return null;

  if (rows.length === 0) {
    return (
      <p className="mb-3 text-sm text-ink-500">{t('spotScreen.onHandEmpty')}</p>
    );
  }

  const filteredTotalAmount = rows.reduce((s, r) => s + r.amount, 0);
  const filteredTotalCost = rows.reduce((s, r) => s + r.cost, 0);
  const filteredValue = rows.reduce((s, r) => s + (r.currentValue ?? 0), 0);
  const filteredUpnl = filteredValue > 0 ? filteredValue - filteredTotalCost : null;
  const filteredUpnlPct =
    filteredUpnl != null && filteredTotalCost > 0 ? (filteredUpnl / filteredTotalCost) * 100 : null;

  function renderReconcileCell(row: SpotHoldingGroupRow) {
    const rec = reconcileForRow(row, reconcileRows);
    if (!rec) return '—';
    if (rec.status === 'match') return <span title={t('spotScreen.reconcileMatch')}>✔</span>;
    if (rec.status === 'spotOnly') {
      return (
        <span className="text-warning" title={t('spotScreen.reconcileSpotOnly')}>
          ⚠
        </span>
      );
    }
    if (rec.status === 'portfolioOnly') {
      return (
        <span className="text-warning" title={t('spotScreen.reconcilePortfolioOnly')}>
          ⚠
        </span>
      );
    }
    return (
      <span
        className="text-warning"
        title={`${t('spotScreen.reconcileMismatchHint')} Δ ${formatSpotAmount(rec.delta)}`}
      >
        ⚠ {formatSpotAmount(Math.abs(rec.delta))}
      </span>
    );
  }

  function draftTransferFromRow(row: SpotHoldingGroupRow, rec: SpotPortfolioReconcileRow) {
    if (!onDraftTransfer) return null;
    const draft = buildReconcileTransferDraft({ ...row, key: rec.key }, rec, reconcileRows);
    if (!draft) return null;
    return (
      <button
        type="button"
        className="mt-1 text-[10px] text-accent underline"
        onClick={() => onDraftTransfer(draft)}
      >
        {t('spotScreen.reconcileDraftTransfer')}
      </button>
    );
  }

  return (
    <section className="mb-4 rounded-xl border border-ink-800 bg-ink-900/80 p-3 sm:p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-500">
        {t('spotScreen.onHandTitle')}
      </h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-ink-800 text-[11px] uppercase tracking-wider text-ink-500">
              <th className="px-2 py-2">{t('spotScreen.colPlace')}</th>
              <th className="px-2 py-2 text-right">{t('spotScreen.colTotalAmount')}</th>
              <th className="px-2 py-2 text-right">{t('spotScreen.colHoldingAvg')}</th>
              <th className="px-2 py-2 text-right">{t('spotScreen.colValue')}</th>
              <th className="px-2 py-2 text-right">{t('spotScreen.colUnrealizedPnl')}</th>
              <th className="px-2 py-2 text-right">{t('spotScreen.colInPortfolio')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const rec = reconcileForRow(row, reconcileRows);
              return (
              <tr key={row.key} className="border-b border-ink-800/60 last:border-0">
                <td className="px-2 py-2 text-ink-200">
                  <span className="text-[10px] text-ink-500">
                    {STORAGE_TYPE_LABELS[row.storageType]}
                  </span>
                  <span className="mt-0.5 block">{row.storageLabel}</span>
                  {row.dexWalletAddress && (
                    <span className="mt-0.5 block font-mono text-[10px] text-ink-500">
                      {formatDexWalletAddress(row.dexWalletAddress)}
                    </span>
                  )}
                  {row.overSold && (
                    <span className="mt-1 block text-[10px] text-warning">
                      {t('spotScreen.holdingOverSoldWarning')}
                    </span>
                  )}
                  {rec && draftTransferFromRow(row, rec)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-ink-100">
                  {formatSpotAmount(row.amount)}
                </td>
                <td className="px-2 py-2 text-right font-mono text-ink-300">
                  {row.amount > SPOT_DUST_EPS ? formatPrice(row.avgPrice) : '—'}
                </td>
                <td className="px-2 py-2 text-right text-ink-200">
                  {row.currentValue != null ? formatMoney(row.currentValue) : '—'}
                </td>
                <td
                  className={`px-2 py-2 text-right ${pnlToneClass(row.unrealizedPnl)}`}
                >
                  {row.unrealizedPnl != null ? (
                    <>
                      {formatSpotPnl(row.unrealizedPnl)}
                      {row.unrealizedPnlPct != null && (
                        <span className="ml-1 text-xs">{formatSpotPct(row.unrealizedPnlPct)}</span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-2 py-2 text-right text-xs text-ink-300">
                  {rec?.status !== 'match' && rec
                    ? formatSpotAmount(rec.portfolioAmount)
                    : rec
                      ? '✔'
                      : '—'}
                  <div className="mt-0.5">{renderReconcileCell(row)}</div>
                </td>
              </tr>
            );})}
            {(storageTypeFilter || locationFilter) && rows.length > 0 ? (
              <tr className="border-t border-ink-700 font-medium text-ink-100">
                <td className="px-2 py-2">{t('spotScreen.onHandSubtotal')}</td>
                <td className="px-2 py-2 text-right font-mono">{formatSpotAmount(filteredTotalAmount)}</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="px-2 py-2 text-right">
                  {filteredValue > 0 ? formatMoney(filteredValue) : '—'}
                </td>
                <td className={`px-2 py-2 text-right ${pnlToneClass(filteredUpnl)}`}>
                  {filteredUpnl != null ? (
                    <>
                      {formatSpotPnl(filteredUpnl)}
                      {filteredUpnlPct != null && (
                        <span className="ml-1 text-xs">{formatSpotPct(filteredUpnlPct)}</span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td />
              </tr>
            ) : total && total.amount > SPOT_DUST_EPS ? (
              <tr className="border-t border-ink-700 font-medium text-ink-100">
                <td className="px-2 py-2">{t('spotScreen.onHandTotal', { asset })}</td>
                <td className="px-2 py-2 text-right font-mono">{formatSpotAmount(total.amount)}</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="px-2 py-2 text-right">
                  {total.currentValue != null ? formatMoney(total.currentValue) : '—'}
                </td>
                <td className={`px-2 py-2 text-right ${pnlToneClass(total.unrealizedPnl)}`}>
                  {total.unrealizedPnl != null ? (
                    <>
                      {formatSpotPnl(total.unrealizedPnl)}
                      {total.unrealizedPnlPct != null && (
                        <span className="ml-1 text-xs">{formatSpotPct(total.unrealizedPnlPct)}</span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td />
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}