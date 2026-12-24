import { useMemo, useState } from 'react';
import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { defaultWatchlistFromTrades } from '@/goldDashboard/goldDashboardLayout';
import { usePreferences } from '@/PreferencesContext';
import { isTradeOpen, type Trade } from '@/types';

type Props = {
  trades: Trade[];
  value: string[] | null;
  onChange: (next: string[] | null) => void;
  onClose: () => void;
};

export default function GoldDashboardWatchlistEditor({ trades, value, onChange, onClose }: Props) {
  const { t } = usePreferences();
  const autoList = useMemo(
    () =>
      defaultWatchlistFromTrades(trades.map((tr) => ({ asset: tr.asset, open: isTradeOpen(tr) }))),
    [trades],
  );
  const [items, setItems] = useState<string[]>(() => (value && value.length > 0 ? [...value] : [...autoList]));
  const [query, setQuery] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);

  const suggestions = useMemo(() => {
    const q = query.trim().toUpperCase();
    const fromTrades = [...new Set(trades.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean))];
    return fromTrades.filter((a) => !items.includes(a) && (!q || a.includes(q))).slice(0, 12);
  }, [trades, items, query]);

  function commit(next: string[]) {
    setItems(next);
    onChange(next);
  }

  function addAsset(asset: string) {
    const a = asset.trim().toUpperCase();
    if (!a || items.includes(a)) return;
    commit([...items, a]);
    setQuery('');
  }

  function removeAsset(asset: string) {
    commit(items.filter((x) => x !== asset));
  }

  function onDrop(target: string) {
    if (!dragId || dragId === target) return;
    const next = [...items];
    const from = next.indexOf(dragId);
    const to = next.indexOf(target);
    if (from < 0 || to < 0) return;
    next.splice(from, 1);
    next.splice(to, 0, dragId);
    commit(next);
    setDragId(null);
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
      data-testid="gold-dash-watchlist-editor"
    >
      <div className="flex max-h-[85vh] w-full max-w-md flex-col rounded-[22px] border border-white/10 bg-ink-900 shadow-xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-base font-semibold text-ink-100">{t('layouts.dashWatchEdit')}</h2>
          <button type="button" className="fluent-focus rounded-full p-1.5 text-ink-400" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <div className="border-b border-white/10 p-3">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('layouts.dashWatchSearch')}
              className="fluent-focus min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100"
            />
            <button
              type="button"
              className="fluent-focus inline-flex items-center gap-1 rounded-lg border border-accent px-3 py-2 text-xs text-accent"
              onClick={() => addAsset(query)}
            >
              <Plus size={14} />
              {t('layouts.dashWatchAdd')}
            </button>
          </div>
          {suggestions.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="rounded-full border border-ink-700 px-2 py-0.5 text-[11px] text-ink-300 hover:border-accent hover:text-accent"
                  onClick={() => addAsset(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {items.map((asset) => (
            <li
              key={asset}
              draggable
              onDragStart={() => setDragId(asset)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(asset)}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-ink-850 px-2 py-2"
            >
              <GripVertical size={14} className="text-ink-600" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-100">{asset}</span>
              <button
                type="button"
                className="fluent-focus rounded-md p-1 text-danger"
                onClick={() => removeAsset(asset)}
                title={t('layouts.dashWatchRemove')}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
          {items.length === 0 ? (
            <li className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</li>
          ) : null}
        </ul>

        <footer className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
          <button
            type="button"
            className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300"
            onClick={() => {
              setItems([...autoList]);
              onChange(null);
            }}
          >
            {t('layouts.dashWatchReset')}
          </button>
          <button
            type="button"
            className="fluent-focus rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink-950"
            onClick={onClose}
          >
            {t('common.close')}
          </button>
        </footer>
      </div>
    </div>
  );
}
