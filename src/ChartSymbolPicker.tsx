import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import {
  filterChartCatalog,
  type ChartPickerEntry,
  type ChartPickerFilter,
} from '@/chartPickerCatalog';
import { tvSymbolLabel } from '@/chartTvSymbol';

const FILTERS: { id: ChartPickerFilter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'crypto', label: 'Крипта' },
  { id: 'stock', label: 'Stock-perp' },
  { id: 'equity', label: 'Акции' },
  { id: 'etf', label: 'ETF' },
  { id: 'index', label: 'Индексы' },
  { id: 'commodity', label: 'Сырьё' },
  { id: 'position', label: 'Позиции' },
];

const KIND_BADGE: Record<ChartPickerEntry['kind'], string> = {
  position: 'Поз.',
  crypto: 'Crypto',
  stock: 'Stock',
  equity: 'Акция',
  etf: 'ETF',
  index: 'Индекс',
  commodity: 'Сырьё',
};

type Props = {
  value: string;
  catalog: ChartPickerEntry[];
  loading?: boolean;
  onChange: (tvSymbol: string) => void;
  onFocus?: () => void;
};

function findEntry(catalog: ChartPickerEntry[], tvSymbol: string): ChartPickerEntry | null {
  const key = tvSymbol.toUpperCase();
  return catalog.find((e) => e.tvSymbol.toUpperCase() === key) ?? null;
}

export default memo(function ChartSymbolPicker({
  value,
  catalog,
  loading = false,
  onChange,
  onFocus,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ChartPickerFilter>('all');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => findEntry(catalog, value), [catalog, value]);

  const results = useMemo(
    () => filterChartCatalog(catalog, query, filter, filter === 'stock' || query.trim() ? 400 : 80),
    [catalog, query, filter],
  );

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const displayValue = open
    ? query
    : selected
      ? `${selected.label}${selected.name && selected.name !== selected.label ? ` · ${selected.name}` : ''}`
      : tvSymbolLabel(value);

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <Search
        size={13}
        className="pointer-events-none absolute left-2 top-1/2 z-10 -translate-y-1/2 text-ink-500"
      />
      <input
        type="text"
        value={displayValue}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
        placeholder="Поиск: BTC, WDC, AAPL, SPY…"
        autoComplete="off"
        spellCheck={false}
        className="fluent-focus w-full rounded border border-ink-700 bg-ink-900 py-1 pl-7 pr-8 font-mono text-xs text-ink-100 outline-none focus:border-accent"
      />
      {loading && (
        <Loader2
          size={13}
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 animate-spin text-ink-500"
        />
      )}

      {open && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 overflow-hidden rounded-lg border border-ink-700 bg-ink-900 shadow-xl"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="flex gap-1 overflow-x-auto border-b border-ink-800 px-2 py-1.5">
            {FILTERS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`fluent-focus shrink-0 rounded px-2 py-0.5 text-[10px] font-medium transition ${
                  filter === tab.id
                    ? 'bg-accent/15 text-accent'
                    : 'text-ink-500 hover:bg-ink-850 hover:text-ink-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <ul className="max-h-56 overflow-y-auto py-1">
            {results.length === 0 ? (
              <li className="px-3 py-2.5 text-xs text-ink-500">
                {loading
                  ? 'Загрузка каталога…'
                  : 'Ничего не найдено. Введите тикер (WDC) или EXCHANGE:SYMBOL'}
              </li>
            ) : (
              results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(item.tvSymbol);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`fluent-focus flex w-full items-center gap-2 px-3 py-1.5 text-left transition hover:bg-ink-850 ${
                      item.tvSymbol.toUpperCase() === value.toUpperCase() ? 'bg-accent/10' : ''
                    }`}
                  >
                    <span className="w-12 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-ink-500">
                      {KIND_BADGE[item.kind]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-ink-100">{item.label}</span>
                      {item.name && item.name !== item.label && (
                        <span className="ml-2 truncate text-[11px] text-ink-400">{item.name}</span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-ink-500">
                      {tvSymbolLabel(item.tvSymbol)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
});
