import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { EVM_CHAIN_CONFIG, type EvmOnChainChain } from '@/evmChains';
import { formatMoney } from '@/types';
import {
  buildWalletMoveHeadline,
  resolveWalletMoveTone,
  type WalletMoveEvent,
  type WalletMoveLocale,
  type WalletMoveTone,
} from '@/walletMoveTypes';

type Row = WalletMoveEvent & { walletName?: string };

type Props = {
  events: Row[];
  loading: boolean;
  error?: string | null;
  emptyLabel: string;
  onRefresh?: () => void;
  showWalletName?: boolean;
};

function localeOf(lang: string | undefined): WalletMoveLocale {
  return lang?.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

function formatWhen(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function toneCardClass(tone: WalletMoveTone): string {
  if (tone === 'receive') return 'border-success/35 bg-success/10';
  if (tone === 'sell') return 'border-danger/35 bg-danger/10';
  if (tone === 'buy') return 'border-amber-500/40 bg-amber-500/10';
  return 'border-ink-700 bg-ink-900/50';
}

function toneTextClass(tone: WalletMoveTone): string {
  if (tone === 'receive') return 'text-success';
  if (tone === 'sell') return 'text-danger';
  if (tone === 'buy') return 'text-amber-300';
  return 'text-ink-100';
}

export default function WalletMovesList({
  events,
  loading,
  error,
  emptyLabel,
  onRefresh,
  showWalletName = false,
}: Props) {
  const { t, preferences } = usePreferences();
  const locale = localeOf(preferences.locale);

  return (
    <div className="space-y-3">
      {onRefresh ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onRefresh()}
            disabled={loading}
            className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-300 hover:bg-ink-800 disabled:opacity-50"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            {t('common.refresh')}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-amber-700/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200/90">
          {error}
        </p>
      ) : null}

      {loading && events.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-500">
          <Loader2 size={16} className="animate-spin text-accent" />
          {t('myWallet.movesLoading')}
        </div>
      ) : events.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-500">{emptyLabel}</p>
      ) : (
        <ul className="space-y-2">
          {events.map((ev) => {
            const name = showWalletName ? ev.walletName ?? '' : '';
            const tone = resolveWalletMoveTone(ev);
            const headline = buildWalletMoveHeadline(ev, name || '—', locale);
            const chainLabel =
              EVM_CHAIN_CONFIG[ev.chain as EvmOnChainChain]?.label ?? ev.chain;
            return (
              <li
                key={ev.id}
                className={`rounded-xl border px-3.5 py-3 ${toneCardClass(tone)}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium leading-snug ${toneTextClass(tone)}`}>
                      {headline}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-500">
                      <span>{formatWhen(ev.time)}</span>
                      <span>·</span>
                      <span>{chainLabel}</span>
                      {ev.protocol ? (
                        <>
                          <span>·</span>
                          <span className="rounded-md border border-ink-700 px-1.5 py-0.5 text-ink-300">
                            {ev.protocol}
                          </span>
                        </>
                      ) : null}
                      {ev.usdNotional > 0 ? (
                        <>
                          <span>·</span>
                          <span className="tabular-nums text-ink-300">
                            {formatMoney(ev.usdNotional)}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <a
                    href={ev.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="fluent-focus inline-flex shrink-0 items-center gap-1 rounded-md border border-ink-700 px-2 py-1 text-[11px] text-accent hover:bg-ink-850"
                  >
                    <ExternalLink size={12} />
                    {t('myWallet.movesOpenTx')}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
