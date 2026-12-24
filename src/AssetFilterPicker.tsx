import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  allLabel?: string;
  /** Value that means “no filter” (default: empty string). */
  allValue?: string;
  searchPlaceholder?: string;
  triggerClassName?: string;
};

export default function AssetFilterPicker({
  value,
  onChange,
  options,
  allLabel = 'Все активы',
  allValue = '',
  searchPlaceholder = 'Символ…',
  triggerClassName = '',
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return options;
    return options.filter((asset) => asset.toUpperCase().includes(q));
  }, [options, search]);

  const selectedLabel = !value || value === allValue ? allLabel : value;

  useEffect(() => {
    if (!open) {
      setSearch('');
      return;
    }
    searchRef.current?.focus();
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function pick(next: string) {
    onChange(next);
    setOpen(false);
    setSearch('');
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`fluent-focus inline-flex h-8 min-w-[7.5rem] max-w-[9.5rem] items-center justify-between gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-2.5 text-xs text-ink-200 transition hover:border-ink-600 focus:border-accent ${triggerClassName}`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-ink-500 transition ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-[120] w-44 rounded-lg border border-ink-700 bg-ink-900 py-1 shadow-2xl">
          <div className="border-b border-ink-800 px-1.5 pb-1.5 pt-1">
            <div className="relative">
              <Search
                size={12}
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ink-500"
              />
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filtered.length === 1) {
                    e.preventDefault();
                    pick(filtered[0]);
                  }
                  if (e.key === 'Escape') setOpen(false);
                }}
                placeholder={searchPlaceholder}
                className="fluent-focus h-7 w-full rounded-md border border-ink-700 bg-ink-950 pl-7 pr-2 text-xs text-ink-100 placeholder:text-ink-600"
              />
            </div>
          </div>
          <ul className="max-h-28 overflow-y-auto overscroll-contain p-1" role="listbox">
            <li>
              <button
                type="button"
                onClick={() => pick(allValue)}
                className={`fluent-focus w-full rounded-md px-2 py-1.5 text-left text-xs transition hover:bg-ink-800 ${
                  !value || value === allValue
                    ? 'bg-accent/10 font-medium text-accent'
                    : 'text-ink-300'
                }`}
              >
                {allLabel}
              </button>
            </li>
            {filtered.length === 0 ? (
              <li className="px-2 py-2 text-center text-[11px] text-ink-500">Не найдено</li>
            ) : (
              filtered.map((asset) => (
                <li key={asset}>
                  <button
                    type="button"
                    onClick={() => pick(asset)}
                    className={`fluent-focus w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition hover:bg-ink-800 ${
                      value === asset ? 'bg-accent/10 text-accent' : 'text-success'
                    }`}
                  >
                    {asset}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
