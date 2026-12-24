import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  label: string;
  values: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
};

export default function TradeChipField({
  label,
  values,
  suggestions,
  onChange,
  placeholder,
}: Props) {
  const { t } = usePreferences();
  const [draft, setDraft] = useState('');
  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent';

  const filtered = useMemo(() => {
    const q = draft.trim().toLowerCase();
    const taken = new Set(values.map((v) => v.toLowerCase()));
    return suggestions
      .filter((s) => !taken.has(s.toLowerCase()))
      .filter((s) => !q || s.toLowerCase().includes(q))
      .slice(0, 8);
  }, [draft, suggestions, values]);

  function add(value: string) {
    const v = value.trim();
    if (!v) return;
    if (values.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, v]);
    setDraft('');
  }

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-ink-400">{label}</label>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-full border border-ink-600 bg-ink-800 px-2 py-0.5 text-xs text-ink-100"
          >
            {v}
            <button
              type="button"
              aria-label={t('tradeForm.removeChip')}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="text-ink-400 hover:text-ink-100"
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            }
          }}
          placeholder={placeholder}
          className={field}
          list={`${label}-suggestions`}
        />
        <button
          type="button"
          onClick={() => add(draft)}
          className="shrink-0 rounded-lg border border-ink-600 px-3 text-xs font-medium text-ink-200 hover:bg-ink-800"
        >
          {t('tradeForm.addChip')}
        </button>
      </div>
      {filtered.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {filtered.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-md bg-ink-800/80 px-2 py-0.5 text-[11px] text-ink-300 hover:text-accent"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
