import { memo } from 'react';
import { Radio } from 'lucide-react';
import { useTickerQuotes } from '@/useTickerQuotes';
import { formatTickerChangePct, formatTickerPrice, type TickerQuote } from '@/tickerAssets';

function TickerItem({ asset, price, changePct }: TickerQuote) {
  const changeColor =
    changePct == null ? 'text-ink-500' : changePct >= 0 ? 'text-success' : 'text-danger';

  return (
    <span className="inline-flex shrink-0 items-center gap-2 px-4 text-xs">
      <span className="font-semibold text-ink-200">{asset}</span>
      <span className="font-medium tabular-nums text-accent">${formatTickerPrice(price)}</span>
      {changePct != null && (
        <span className={`font-medium tabular-nums ${changeColor}`}>
          {formatTickerChangePct(changePct)}
        </span>
      )}
      <span className="text-ink-700">|</span>
    </span>
  );
}

export default memo(function TickerTape({ enabled = true }: { enabled?: boolean }) {
  const { quotes, loading } = useTickerQuotes(enabled);

  if (!loading && quotes.length === 0) return null;

  const track = quotes.length > 0 ? [...quotes, ...quotes] : [];

  return (
    <div
      className="relative shrink-0 overflow-hidden border-b border-ink-800 bg-ink-900/90"
      aria-label="Котировки топ активов"
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-ink-900 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-ink-900 to-transparent" />

      <div className="flex h-8 items-center">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-ink-800 px-3 text-[10px] font-medium uppercase tracking-wide text-ink-500">
          <Radio size={11} className={loading ? 'animate-pulse text-accent' : 'text-accent'} />
          <span className="hidden sm:inline">Live</span>
        </div>

        <div className="ticker-viewport min-w-0 flex-1 overflow-hidden">
          {loading && quotes.length === 0 ? (
            <div className="px-4 text-xs text-ink-500">Загрузка котировок…</div>
          ) : (
            <div className="ticker-track flex w-max items-center py-1.5">
              {track.map((q, i) => (
                <TickerItem key={`${q.asset}-${i}`} {...q} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
