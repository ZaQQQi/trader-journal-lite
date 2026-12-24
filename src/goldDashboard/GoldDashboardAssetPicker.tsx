import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { normalizeHlAssetKey } from '@/tradeFeeFunding';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  value: string;
  onChange: (asset: string) => void;
  /** Assets from open positions / trades — shown first. */
  preferred: string[];
  /** Full HL universe (main + xyz, already journal-mapped). */
  universe: string[];
  loading?: boolean;
};

export default function GoldDashboardAssetPicker({
  value,
  onChange,
  preferred,
  universe,
  loading,
}: Props) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const preferredSet = useMemo(
    () => new Set(preferred.map((a) => normalizeHlAssetKey(a)).filter(Boolean)),
    [preferred],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const all = [
      ...preferred.map((a) => normalizeHlAssetKey(a)).filter(Boolean),
      ...universe.filter((a) => !preferredSet.has(a)),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const a of all) {
      if (seen.has(a)) continue;
      if (q && !a.includes(q)) continue;
      seen.add(a);
      out.push(a);
    }
    return out.slice(0, 80);
  }, [preferred, universe, preferredSet, query]);

  return (
    <div ref={rootRef} className="relative min-w-[7.5rem] flex-1">
      <button
        type="button"
        className="fluent-focus flex w-full items-center justify-between gap-1 rounded-lg border border-ink-700 bg-ink-950 px-2 py-1.5 text-left text-[11px] text-ink-100"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="truncate font-medium">{value || '—'}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-500" />
      </button>
      {open ? (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-white/10 bg-ink-900 shadow-xl">
          <div className="flex items-center gap-1.5 border-b border-white/10 px-2 py-1.5">
            <Search size={12} className="text-ink-500" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('layouts.dashWatchSearch')}
              className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-100 outline-none"
            />
          </div>
          <ul className="max-h-48 overflow-y-auto py-1">
            {loading && filtered.length === 0 ? (
              <li className="px-3 py-2 text-[11px] text-ink-500">{t('layouts.dashLoading')}</li>
            ) : null}
            {!loading && filtered.length === 0 ? (
              <li className="px-3 py-2 text-[11px] text-ink-500">{t('layouts.dashEmpty')}</li>
            ) : null}
            {filtered.map((a) => (
              <li key={a}>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] hover:bg-white/5 ${
                    a === value ? 'text-accent' : 'text-ink-100'
                  }`}
                  onClick={() => {
                    onChange(a);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span>{a}</span>
                  {preferredSet.has(a) ? (
                    <span className="text-[9px] text-ink-500">{t('layouts.dashFromTrades')}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Load HL main + xyz universe as journal asset keys (CL→WTIOIL). */
export async function fetchHlUniverseAssets(): Promise<string[]> {
  try {
    const { postHyperliquidInfo } = await import('@/hyperliquidApi');
    const packs = await Promise.all([
      postHyperliquidInfo<{ universe?: { name: string }[] }>({ type: 'meta' }),
      postHyperliquidInfo<{ universe?: { name: string }[] }>({ type: 'meta', dex: 'xyz' }).catch(
        () => null,
      ),
    ]);
    const out: string[] = [];
    const seen = new Set<string>();
    for (const pack of packs) {
      for (const u of pack?.universe ?? []) {
        const asset = normalizeHlAssetKey(u.name);
        if (!asset || seen.has(asset)) continue;
        seen.add(asset);
        out.push(asset);
      }
    }
    return out.sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}
