import { Loader2, RefreshCw } from 'lucide-react';
import {
  canonicalPortfolioAsset,
  formatHoldingAmount,
  type CryptoHolding,
} from '@/portfolioTypes';
import type { MyWalletEntry } from '@/myWalletTypes';
import { useOnchainHoldingBalances } from '@/useOnchainHoldingBalances';
import { usePreferences } from '@/PreferencesContext';
import { matchHoldingToEvmWallet } from '@/onchain/matchHoldingWallet';

type Props = {
  holdings: CryptoHolding[];
  wallets: MyWalletEntry[];
  onAcceptAmount: (holdingId: string, amount: number) => void;
};

export default function PortfolioOnchainPanel({ holdings, wallets, onAcceptAmount }: Props) {
  const { t } = usePreferences();
  const { cells, loading, error, refresh, hasAddresses, fetchedAt } = useOnchainHoldingBalances(
    holdings,
    wallets,
    true,
  );

  const rows = holdings
    .map((holding) => {
      const match = matchHoldingToEvmWallet(holding, wallets);
      if (!match) return null;
      const key = `${canonicalPortfolioAsset(holding.asset)}|${holding.storageType}|${holding.storageLabel}`;
      const cell = cells.get(key);
      return { holding, match, cell };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  if (!hasAddresses && rows.length === 0) {
    return (
      <section className="rounded-xl border border-ink-800 bg-ink-900/40 p-4">
        <h3 className="text-sm font-semibold text-ink-100" data-testid="portfolio-onchain">
          {t('portfolioOnchain.title')}
        </h3>
        <p className="mt-1 text-xs text-ink-500">{t('portfolioOnchain.noWallets')}</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-ink-800 bg-ink-900/40 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink-100" data-testid="portfolio-onchain">
            {t('portfolioOnchain.title')}
          </h3>
          <p className="mt-1 text-xs text-ink-500">{t('portfolioOnchain.hint')}</p>
          {fetchedAt && (
            <p className="mt-1 text-[11px] text-ink-600">
              {t('portfolioOnchain.updated')}: {new Date(fetchedAt).toLocaleTimeString()}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-200 hover:bg-ink-850 disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {t('portfolioOnchain.refresh')}
        </button>
      </div>

      {error ? (
        <p className="mb-2 text-xs text-amber-400" role="status">
          {t('portfolioOnchain.error')}: {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-sm text-ink-500">{t('portfolioOnchain.empty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-ink-800">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-800 bg-ink-850 text-[11px] uppercase tracking-wide text-ink-500">
                <th className="px-3 py-2">{t('portfolioOnchain.colAsset')}</th>
                <th className="px-3 py-2">{t('portfolioOnchain.colWallet')}</th>
                <th className="px-3 py-2 text-right">{t('portfolioOnchain.colManual')}</th>
                <th className="px-3 py-2 text-right">{t('portfolioOnchain.colOnchain')}</th>
                <th className="px-3 py-2 text-right">{t('portfolioOnchain.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ holding, match, cell }) => {
                const onchain = cell?.onchainAmount ?? null;
                const rowError = cell?.error ?? null;
                const significant = cell?.significant ?? false;
                const highlight = significant
                  ? 'bg-warning/10 text-warning'
                  : 'text-ink-200';
                return (
                  <tr key={holding.id} className="border-b border-ink-800/70 last:border-0">
                    <td className="px-3 py-2 font-medium text-success">{holding.asset}</td>
                    <td className="px-3 py-2 text-xs text-ink-400">
                      <div>{holding.storageLabel}</div>
                      <div className="font-mono text-[10px] text-ink-600">
                        {match.address.slice(0, 6)}…{match.address.slice(-4)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink-200">
                      {formatHoldingAmount(holding.amount)}
                    </td>
                    <td className={`px-3 py-2 text-right font-mono ${highlight}`}>
                      {loading && onchain == null && !rowError ? (
                        <span className="text-ink-500">…</span>
                      ) : onchain == null ? (
                        <span className="text-ink-500" title={rowError ?? undefined}>
                          {t('portfolioOnchain.noData')}
                          {rowError ? ` · ${rowError}` : ''}
                        </span>
                      ) : (
                        formatHoldingAmount(onchain)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={onchain == null || !significant}
                        onClick={() => {
                          if (onchain == null) return;
                          const ok = window.confirm(
                            t('portfolioOnchain.acceptConfirm', {
                              asset: holding.asset,
                              from: formatHoldingAmount(holding.amount),
                              to: formatHoldingAmount(onchain),
                            }),
                          );
                          if (!ok) return;
                          onAcceptAmount(holding.id, onchain);
                        }}
                        className="fluent-focus rounded-md border border-accent/40 px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent/15 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {t('portfolioOnchain.accept')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
