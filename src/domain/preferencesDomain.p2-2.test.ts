import { describe, expect, it } from 'vitest';
import { parsePreferences } from '@/domain/preferencesDomain';
import { DEFAULT_CHECKLIST_TEMPLATE } from '@/preferencesStorageTypes';

describe('preferences P2-2 taxonomy', () => {
  it('round-trips tag/mistake/checklist presets', () => {
    const raw = JSON.stringify({
      theme: 'slate',
      locale: 'ru',
      tradeTagPresets: ['breakout', 'scalp'],
      tradeMistakePresets: ['FOMO'],
      tradeChecklistTemplate: [
        { id: 'plan', label: 'Plan ready' },
        { id: 'risk', label: 'Risk set' },
      ],
    });
    const prefs = parsePreferences(raw);
    expect(prefs.tradeTagPresets).toEqual(['breakout', 'scalp']);
    expect(prefs.tradeMistakePresets).toEqual(['FOMO']);
    expect(prefs.tradeChecklistTemplate).toEqual([
      { id: 'plan', label: 'Plan ready' },
      { id: 'risk', label: 'Risk set' },
    ]);
  });

  it('defaults checklist template when missing', () => {
    const prefs = parsePreferences(JSON.stringify({ theme: 'slate' }));
    expect(prefs.tradeTagPresets).toEqual([]);
    expect(prefs.tradeMistakePresets).toEqual([]);
    expect(prefs.tradeChecklistTemplate.map((i) => i.id)).toEqual(
      DEFAULT_CHECKLIST_TEMPLATE.map((i) => i.id),
    );
  });
});
