import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import type { TradeChecklistTemplateItem } from '@/preferencesStorageTypes';

function ListEditor({
  title,
  hint,
  values,
  onChange,
  placeholder,
}: {
  title: string;
  hint: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const { t } = usePreferences();
  const [draft, setDraft] = useState('');
  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent';

  function add() {
    const v = draft.trim();
    if (!v) return;
    if (values.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, v]);
    setDraft('');
  }

  return (
    <section className="rounded-xl border border-ink-800 bg-ink-900/50 p-4">
      <h3 className="text-sm font-semibold text-ink-100">{title}</h3>
      <p className="mt-1 text-xs text-ink-500">{hint}</p>
      <ul className="mt-3 space-y-1">
        {values.map((v) => (
          <li
            key={v}
            className="flex items-center justify-between gap-2 rounded-lg bg-ink-850 px-3 py-1.5 text-sm text-ink-200"
          >
            <span>{v}</span>
            <button
              type="button"
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="text-ink-500 hover:text-danger"
              aria-label={t('tradeForm.removeChip')}
            >
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
          placeholder={placeholder}
          className={field}
        />
        <button
          type="button"
          onClick={add}
          className="inline-flex items-center gap-1 rounded-lg bg-accent/20 px-3 text-xs font-semibold text-accent"
        >
          <Plus size={14} />
          {t('tradeForm.addChip')}
        </button>
      </div>
    </section>
  );
}

export default function JournalTaxonomySettingsTab() {
  const { t, preferences, updatePreferences } = usePreferences();
  const [newLabel, setNewLabel] = useState('');

  function updateTemplate(next: TradeChecklistTemplateItem[]) {
    updatePreferences({ tradeChecklistTemplate: next });
  }

  function addChecklistItem() {
    const label = newLabel.trim();
    if (!label) return;
    const id = `c_${Date.now().toString(36)}`;
    updateTemplate([...preferences.tradeChecklistTemplate, { id, label }]);
    setNewLabel('');
  }

  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent';

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-400">{t('settings.journalTaxonomyHint')}</p>

      <ListEditor
        title={t('settings.tradeTagsTitle')}
        hint={t('settings.tradeTagsHint')}
        values={preferences.tradeTagPresets}
        onChange={(tradeTagPresets) => updatePreferences({ tradeTagPresets })}
        placeholder={t('tradeForm.tagsPlaceholder')}
      />
      <ListEditor
        title={t('settings.tradeMistakesTitle')}
        hint={t('settings.tradeMistakesHint')}
        values={preferences.tradeMistakePresets}
        onChange={(tradeMistakePresets) => updatePreferences({ tradeMistakePresets })}
        placeholder={t('tradeForm.mistakesPlaceholder')}
      />

      <section className="rounded-xl border border-ink-800 bg-ink-900/50 p-4">
        <h3 className="text-sm font-semibold text-ink-100">{t('settings.checklistTitle')}</h3>
        <p className="mt-1 text-xs text-ink-500">{t('settings.checklistHint')}</p>
        <ul className="mt-3 space-y-2">
          {preferences.tradeChecklistTemplate.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <input
                className={field}
                value={item.label}
                onChange={(e) => {
                  const label = e.target.value;
                  updateTemplate(
                    preferences.tradeChecklistTemplate.map((row) =>
                      row.id === item.id ? { ...row, label } : row,
                    ),
                  );
                }}
              />
              <button
                type="button"
                onClick={() =>
                  updateTemplate(
                    preferences.tradeChecklistTemplate.filter((row) => row.id !== item.id),
                  )
                }
                className="shrink-0 text-ink-500 hover:text-danger"
                aria-label={t('tradeForm.removeChip')}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addChecklistItem())}
            placeholder={t('settings.checklistNewPlaceholder')}
            className={field}
          />
          <button
            type="button"
            onClick={addChecklistItem}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent/20 px-3 text-xs font-semibold text-accent"
          >
            <Plus size={14} />
            {t('tradeForm.addChip')}
          </button>
        </div>
      </section>
    </div>
  );
}
