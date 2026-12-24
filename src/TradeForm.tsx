import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  type Trade,
  type TradeInput,
  type Market,
  type QuoteUnit,
  type InstrumentType,
  TRADE_EMOTIONS,
  type TradeEmotion,
  MARKET_LABELS,
  INSTRUMENT_LABELS,
  assetsForMarket,
  venuesForMarket,
  venueLabel,
  quoteUnitLabel,
  calcPositionValue,
  formatSizeInput,
  roundSize,
  suggestedSizeFromPositionValue,
} from '@/types';
import { findMatchingOpenTrade } from '@/tradeAveraging';
import { usePreferences } from '@/PreferencesContext';
import TradeRiskCalculator from '@/TradeRiskCalculator';
import TradeChipField from '@/TradeChipField';
import TradeAttachmentsField from '@/TradeAttachmentsField';
import TradeGoalsLimitBanner from '@/TradeGoalsLimitBanner';
import { ViewErrorBoundary } from '@/ViewErrorBoundary';

type Props = {
  initial?: Trade | null;
  existingTrades: Trade[];
  onSave: (data: TradeInput, id?: string) => void;
  onClose: () => void;
};

const DECIMAL_INPUT = /^\d*[.,]?\d*$/;

function parseDecimalInput(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '.') return 0;
  const n = parseFloat(normalized);
  return Number.isNaN(n) ? 0 : n;
}

export default function TradeForm({ initial, existingTrades, onSave, onClose }: Props) {
  const { t, preferences, updatePreferences } = usePreferences();
  const [form, setForm] = useState<TradeInput>(() => {
    const template = preferences.tradeChecklistTemplate;
    const checklist =
      initial?.checklist ??
      (initial
        ? undefined
        : template.map((item) => ({ id: item.id, done: false })));
    return {
      market: initial?.market ?? 'crypto',
      instrumentType: initial?.instrumentType ?? 'perp',
      asset: initial?.asset ?? '',
      venue: initial?.venue ?? initial?.dex ?? '',
      dex: initial?.dex ?? initial?.venue ?? '',
      side: initial?.side ?? 'long',
      entryDate: initial?.entryDate ?? new Date().toISOString().slice(0, 10),
      entryPrice: initial?.entryPrice ?? 0,
      size: initial?.size ?? 0,
      quoteVolume: initial?.quoteVolume,
      quoteUnit: initial?.quoteUnit ?? 'usd',
      margin: initial?.margin,
      leverage: initial?.leverage,
      exitDate: initial?.exitDate ?? '',
      exitPrice: initial?.exitPrice ?? undefined,
      fee: initial?.fee ?? undefined,
      note: initial?.note ?? '',
      stopLoss: initial?.stopLoss,
      takeProfit: initial?.takeProfit,
      riskAmount: initial?.riskAmount,
      tags: initial?.tags ? [...initial.tags] : [],
      mistakes: initial?.mistakes ? [...initial.mistakes] : [],
      emotion: initial?.emotion,
      checklist: checklist ? checklist.map((c) => ({ ...c })) : undefined,
      attachments: initial?.attachments ? [...initial.attachments] : [],
    };
  });
  const [sizeInput, setSizeInput] = useState(() =>
    initial?.size ? formatSizeInput(initial.size) : '',
  );
  /** True when the user (or risk-calc Apply) set size explicitly — skip auto PV/entry. */
  const [sizeManual, setSizeManual] = useState(() => Boolean(initial?.size && initial.size > 0));

  const tagSuggestions = useMemo(() => {
    const fromTrades = existingTrades.flatMap((tr) => tr.tags ?? []);
    return [...new Set([...preferences.tradeTagPresets, ...fromTrades])];
  }, [existingTrades, preferences.tradeTagPresets]);

  const mistakeSuggestions = useMemo(() => {
    const fromTrades = existingTrades.flatMap((tr) => tr.mistakes ?? []);
    return [...new Set([...preferences.tradeMistakePresets, ...fromTrades])];
  }, [existingTrades, preferences.tradeMistakePresets]);

  const checklistLabels = useMemo(() => {
    const map = new Map(preferences.tradeChecklistTemplate.map((i) => [i.id, i.label]));
    return map;
  }, [preferences.tradeChecklistTemplate]);

  const emotionLabels = useMemo(
    (): Record<TradeEmotion, string> => ({
      calm: t('tradeForm.emotion_calm'),
      fear: t('tradeForm.emotion_fear'),
      greed: t('tradeForm.emotion_greed'),
      fomo: t('tradeForm.emotion_fomo'),
      revenge: t('tradeForm.emotion_revenge'),
      fatigue: t('tradeForm.emotion_fatigue'),
      confidence: t('tradeForm.emotion_confidence'),
    }),
    [t],
  );

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  function setMarket(m: Market) {
    setForm((f) => ({
      ...f,
      market: m,
      asset: '',
      venue: '',
      dex: '',
      instrumentType: m === 'crypto' ? f.instrumentType : 'perp',
    }));
  }

  function setInstrumentType(instrumentType: InstrumentType) {
    setForm((f) => ({
      ...f,
      instrumentType,
      quoteUnit: instrumentType === 'spot' ? 'usdc' : f.quoteUnit === 'usdc' ? 'usd' : f.quoteUnit,
    }));
  }

  function handleSizeChange(raw: string) {
    if (raw !== '' && !DECIMAL_INPUT.test(raw)) return;
    setSizeInput(raw);
    if (raw.trim() === '') {
      setSizeManual(false);
      setForm((f) => ({ ...f, size: 0 }));
      return;
    }
    setSizeManual(true);
    setForm((f) => ({ ...f, size: parseDecimalInput(raw) }));
  }

  function handleSizeBlur() {
    const parsed = parseDecimalInput(sizeInput);
    if (parsed <= 0) {
      setSizeManual(false);
      setForm((f) => ({ ...f, size: 0 }));
      setSizeInput('');
      return;
    }
    setSizeManual(true);
    setForm((f) => ({ ...f, size: parsed }));
    setSizeInput(formatSizeInput(parsed));
  }

  // Auto Size = Position Value / entry when the user has not typed size manually.
  useEffect(() => {
    if (sizeManual) return;
    const pv = calcPositionValue(form.margin, form.leverage) ?? form.quoteVolume;
    const next = suggestedSizeFromPositionValue(pv, form.entryPrice);
    if (next == null) return;
    setForm((f) => (f.size === next ? f : { ...f, size: next }));
    setSizeInput((prev) => {
      const formatted = formatSizeInput(next);
      return prev === formatted ? prev : formatted;
    });
  }, [form.margin, form.leverage, form.quoteVolume, form.entryPrice, sizeManual]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.asset.trim() || form.entryPrice <= 0) return;
    const quoteVolume = calcPositionValue(form.margin, form.leverage) ?? form.quoteVolume;
    let size = parseDecimalInput(sizeInput);
    if (size <= 0 && quoteVolume != null && quoteVolume > 0) {
      size = roundSize(quoteVolume / form.entryPrice);
    }
    if (size <= 0 && !(quoteVolume && quoteVolume > 0)) return;
    const tags = (form.tags ?? []).map((x) => x.trim()).filter(Boolean);
    const mistakes = (form.mistakes ?? []).map((x) => x.trim()).filter(Boolean);
    // Persist newly used chips into presets (settings-editable lists).
    const nextTagPresets = [...new Set([...preferences.tradeTagPresets, ...tags])].slice(0, 80);
    const nextMistakePresets = [...new Set([...preferences.tradeMistakePresets, ...mistakes])].slice(
      0,
      80,
    );
    if (
      nextTagPresets.length !== preferences.tradeTagPresets.length ||
      nextMistakePresets.length !== preferences.tradeMistakePresets.length
    ) {
      updatePreferences({
        tradeTagPresets: nextTagPresets,
        tradeMistakePresets: nextMistakePresets,
      });
    }
    onSave(
      {
        ...form,
        size,
        quoteVolume,
        tags: tags.length ? tags : undefined,
        mistakes: mistakes.length ? mistakes : undefined,
        stopLoss: form.stopLoss && form.stopLoss > 0 ? form.stopLoss : undefined,
        takeProfit: form.takeProfit && form.takeProfit > 0 ? form.takeProfit : undefined,
        riskAmount: form.riskAmount && form.riskAmount > 0 ? form.riskAmount : undefined,
        emotion: form.emotion,
        checklist: form.checklist?.length ? form.checklist : undefined,
        attachments: form.attachments?.length ? form.attachments : undefined,
        exitDate: form.exitDate || undefined,
      },
      initial?.id,
    );
  }

  const positionValue = calcPositionValue(form.margin, form.leverage) ?? form.quoteVolume;

  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-sm text-ink-100 placeholder:text-ink-500 outline-none transition focus:border-accent focus:bg-ink-800';
  const label = 'mb-1.5 block text-xs font-medium text-ink-400';

  const popularAssets = assetsForMarket(form.market);
  const venues = venuesForMarket(form.market);
  const vLabel = venueLabel(form.market);
  const sizeLabel = form.asset.trim()
    ? `Size (${form.asset.trim()})`
    : form.market === 'commodities'
      ? 'Size (унции/ед.)'
      : form.market === 'stocks'
        ? 'Size (акции)'
        : 'Size';

  const quoteOptions: QuoteUnit[] = ['usd', 'usdt', 'usdc'];

  const mergeTarget = useMemo(() => {
    if (initial) return undefined;
    if (form.exitPrice != null) return undefined;
    if (!form.asset.trim() || form.entryPrice <= 0 || form.size <= 0) return undefined;
    return findMatchingOpenTrade(existingTrades, form);
  }, [initial, form, existingTrades]);

  const previewAvg = useMemo(() => {
    if (!mergeTarget || form.size <= 0 || form.entryPrice <= 0) return null;
    const totalSize = mergeTarget.size + form.size;
    const avg =
      (mergeTarget.entryPrice * mergeTarget.size + form.entryPrice * form.size) / totalSize;
    return { avg, totalSize, legs: (mergeTarget.entryLegs?.length ?? 1) + 1 };
  }, [mergeTarget, form.entryPrice, form.size]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-md sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="acrylic max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-ink-700 p-6 sm:rounded-xl animate-slide-up sm:animate-fade-in"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {initial ? 'Редактировать сделку' : 'Новая сделка'}
          </h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-400 transition hover:bg-ink-700 hover:text-ink-100"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mergeTarget && previewAvg && (
            <div className="rounded-lg border border-accent/30 bg-accent/5 px-3 py-2.5 text-xs text-ink-300">
              <p className="font-medium text-accent">
                Усреднение открытой позиции · {mergeTarget.asset} {mergeTarget.side}
              </p>
              <p className="mt-1 text-ink-400">
                Было: {formatSizeInput(mergeTarget.size)} @ $
                {mergeTarget.entryPrice.toLocaleString('ru-RU')}
                {' → '}
                станет: {formatSizeInput(previewAvg.totalSize)} @ $
                {previewAvg.avg.toLocaleString('ru-RU')} ({previewAvg.legs} входов)
              </p>
            </div>
          )}
          <TradeGoalsLimitBanner />
          {/* Market selector */}
          <div>
            <label className={label}>Рынок</label>
            <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-1">
              {(['crypto', 'stocks', 'commodities'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMarket(m)}
                  className={`flex-1 rounded-lg py-2 text-xs font-medium transition ${
                    form.market === m ? 'bg-accent text-ink-950' : 'text-ink-500 hover:text-ink-300'
                  }`}
                >
                  {MARKET_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          {form.market === 'crypto' && (
            <div>
              <label className={label}>Тип инструмента</label>
              <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-1">
                {(['perp', 'spot'] as const).map((inst) => (
                  <button
                    key={inst}
                    type="button"
                    onClick={() => setInstrumentType(inst)}
                    className={`flex-1 rounded-lg py-2 text-xs font-medium transition ${
                      form.instrumentType === inst
                        ? 'bg-accent text-ink-950'
                        : 'text-ink-500 hover:text-ink-300'
                    }`}
                  >
                    {INSTRUMENT_LABELS[inst]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Asset + Venue */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={label}>Актив</label>
              <input
                data-testid="trade-asset"
                value={form.asset}
                onChange={(e) => setForm({ ...form, asset: e.target.value.toUpperCase() })}
                placeholder={
                  form.market === 'crypto'
                    ? 'Напр. BTC'
                    : form.market === 'stocks'
                      ? 'Напр. AAPL'
                      : 'Напр. XAU'
                }
                className={field}
                list="popular-assets"
              />
              <datalist id="popular-assets">
                {popularAssets.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {popularAssets.slice(0, 6).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setForm({ ...form, asset: a })}
                    className={`rounded-lg px-2.5 py-1 text-xs transition ${
                      form.asset === a
                        ? 'bg-accent text-ink-950'
                        : 'bg-ink-800 text-ink-400 hover:bg-ink-700 hover:text-ink-200'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={label}>{vLabel}</label>
              <select
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value, dex: e.target.value })}
                className={field}
              >
                <option value="">Не выбрана</option>
                {venues.map((d, i) => (
                  <option key={i} value={`${d.name} · ${d.chain}`}>
                    {d.name} — {d.chain}
                  </option>
                ))}
              </select>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {venues.slice(0, form.market === 'crypto' ? 10 : 6).map((d, i) => {
                  const val = `${d.name} · ${d.chain}`;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setForm({ ...form, venue: val, dex: val })}
                      className={`rounded-lg px-2.5 py-1 text-xs transition ${
                        form.venue === val
                          ? 'bg-accent text-ink-950'
                          : 'bg-ink-800 text-ink-400 hover:bg-ink-700 hover:text-ink-200'
                      }`}
                    >
                      {d.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Entry */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Дата входа</label>
              <input
                type="date"
                data-testid="trade-entry-date"
                value={form.entryDate}
                onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                className={field}
              />
            </div>
            <div>
              <label className={label}>Цена входа ($)</label>
              <input
                data-testid="trade-entry-price"
                type="number"
                step="any"
                min="0"
                value={form.entryPrice || ''}
                onChange={(e) => setForm({ ...form, entryPrice: parseFloat(e.target.value) || 0 })}
                className={field}
              />
            </div>
          </div>

          {form.market === 'crypto' && (
            <div>
              <label className={label}>Направление</label>
              <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-1">
                {(['long', 'short'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    data-testid={`trade-side-${s}`}
                    onClick={() => setForm({ ...form, side: s })}
                    className={`flex-1 rounded-lg py-2 text-xs font-medium transition ${
                      form.side === s
                        ? s === 'long'
                          ? 'bg-success/20 text-success'
                          : 'bg-danger/20 text-danger'
                        : 'text-ink-500 hover:text-ink-300'
                    }`}
                  >
                    {s === 'long' ? 'Long' : 'Short'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Leverage */}
          <div>
            <label className={label}>Кредитное плечо</label>
            <div className="relative">
              <input
                data-testid="trade-leverage"
                type="number"
                step="1"
                min="1"
                value={form.leverage ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    leverage: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                placeholder="Напр. 10"
                className={field + ' pr-8'}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-500">
                x
              </span>
            </div>
          </div>

          {/* Margin */}
          <div>
            <label className={label}>Margin</label>
            <input
              data-testid="trade-margin"
              type="number"
              step="any"
              min="0"
              value={form.margin ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  margin: e.target.value ? parseFloat(e.target.value) : undefined,
                })
              }
              placeholder="Напр. 1000"
              className={field}
            />
          </div>

          {/* Position Value */}
          <div>
            <label className={label}>Position Value</label>
            <div className="flex gap-2">
              <input
                data-testid="trade-position-value"
                type="text"
                readOnly
                value={
                  positionValue != null
                    ? positionValue.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
                    : ''
                }
                placeholder={form.margin && form.leverage ? '—' : 'Margin × Leverage'}
                className={field + ' cursor-default bg-ink-900 text-ink-300'}
              />
              <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-1">
                {quoteOptions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setForm({ ...form, quoteUnit: q })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      form.quoteUnit === q
                        ? 'bg-ink-700 text-ink-100'
                        : 'text-ink-500 hover:text-ink-300'
                    }`}
                  >
                    {quoteUnitLabel(q)}
                  </button>
                ))}
              </div>
            </div>
            {form.margin != null &&
              form.leverage != null &&
              form.margin > 0 &&
              form.leverage > 0 && (
                <p className="mt-1.5 text-xs text-ink-500">
                  {form.margin.toLocaleString('ru-RU')} × {form.leverage}x ={' '}
                  {positionValue?.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}{' '}
                  {quoteUnitLabel(form.quoteUnit)}
                </p>
              )}
          </div>

          {/* Size in asset (trade pair) */}
          <div>
            <label className={label}>{sizeLabel}</label>
            <input
              data-testid="trade-size"
              type="text"
              inputMode="decimal"
              value={sizeInput}
              onChange={(e) => handleSizeChange(e.target.value)}
              onBlur={handleSizeBlur}
              placeholder="Напр. 0.5"
              className={field}
            />
          </div>

          {/* Exit */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Дата выхода (необязательно)</label>
              <input
                type="date"
                value={form.exitDate ?? ''}
                onChange={(e) => setForm({ ...form, exitDate: e.target.value || undefined })}
                className={field}
              />
            </div>
            <div>
              <label className={label}>Цена выхода ($)</label>
              <input
                data-testid="trade-exit-price"
                type="number"
                step="any"
                min="0"
                value={form.exitPrice ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    exitPrice: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className={field}
              />
            </div>
          </div>

          <TradeRiskCalculator
            side={form.side}
            entryPrice={form.entryPrice}
            stopLoss={form.stopLoss}
            takeProfit={form.takeProfit}
            onApply={(next) => {
              setSizeManual(true);
              setForm((f) => ({
                ...f,
                stopLoss: next.stopLoss,
                takeProfit: next.takeProfit,
                riskAmount: next.riskAmount,
                leverage: next.leverage ?? f.leverage,
                margin: next.margin ?? f.margin,
                size: next.size,
              }));
              setSizeInput(formatSizeInput(next.size));
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{t('tradeForm.stopLoss')}</label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.stopLoss ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stopLoss: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className={field}
              />
            </div>
            <div>
              <label className={label}>{t('tradeForm.takeProfit')}</label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.takeProfit ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    takeProfit: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className={field}
              />
            </div>
            <div className="col-span-2">
              <label className={label}>{t('tradeForm.riskAmount')}</label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.riskAmount ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    riskAmount: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className={field}
                placeholder="$"
              />
            </div>
          </div>

          <TradeChipField
            label={t('tradeForm.tags')}
            values={form.tags ?? []}
            suggestions={tagSuggestions}
            onChange={(tags) => setForm({ ...form, tags })}
            placeholder={t('tradeForm.tagsPlaceholder')}
          />
          <TradeChipField
            label={t('tradeForm.mistakes')}
            values={form.mistakes ?? []}
            suggestions={mistakeSuggestions}
            onChange={(mistakes) => setForm({ ...form, mistakes })}
            placeholder={t('tradeForm.mistakesPlaceholder')}
          />

          <div>
            <label className={label}>{t('tradeForm.emotion')}</label>
            <div className="flex flex-wrap gap-1.5">
              {TRADE_EMOTIONS.map((emotion) => (
                <button
                  key={emotion}
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      emotion: form.emotion === emotion ? undefined : emotion,
                    })
                  }
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    form.emotion === emotion
                      ? 'bg-accent/25 text-accent'
                      : 'bg-ink-800 text-ink-300 hover:text-ink-100'
                  }`}
                >
                  {emotionLabels[emotion]}
                </button>
              ))}
            </div>
          </div>

          {(form.checklist?.length || preferences.tradeChecklistTemplate.length > 0) && (
            <div>
              <label className={label}>{t('tradeForm.checklist')}</label>
              <ul className="space-y-1.5">
                {(form.checklist ??
                  preferences.tradeChecklistTemplate.map((item) => ({
                    id: item.id,
                    done: false,
                  }))).map((item) => (
                  <li key={item.id}>
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={(e) => {
                          const base =
                            form.checklist ??
                            preferences.tradeChecklistTemplate.map((tpl) => ({
                              id: tpl.id,
                              done: false,
                            }));
                          setForm({
                            ...form,
                            checklist: base.map((row) =>
                              row.id === item.id ? { ...row, done: e.target.checked } : row,
                            ),
                          });
                        }}
                        className="rounded border-ink-600"
                      />
                      <span>
                        {checklistLabels.get(item.id) ?? item.id}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ViewErrorBoundary label="trade-attachments">
            <TradeAttachmentsField
              attachments={form.attachments ?? []}
              onChange={(attachments) => setForm({ ...form, attachments })}
              asset={form.asset}
              entryPrice={form.entryPrice}
              exitPrice={form.exitPrice}
              entryDate={form.entryDate}
              exitDate={typeof form.exitDate === 'string' ? form.exitDate : undefined}
              side={form.side}
            />
          </ViewErrorBoundary>

          {/* Fee + Note */}
          <div>
            <label className={label}>Комиссия ($, необязательно)</label>
            <input
              type="number"
              step="any"
              min="0"
              value={form.fee ?? ''}
              onChange={(e) =>
                setForm({ ...form, fee: e.target.value ? parseFloat(e.target.value) : undefined })
              }
              className={field}
            />
          </div>
          <div>
            <label className={label}>Заметка</label>
            <textarea
              value={form.note ?? ''}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              rows={2}
              placeholder="Комментарий к сделке..."
              className={field + ' resize-none'}
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              data-testid="trade-cancel"
              onClick={onClose}
              className="flex-1 rounded-lg border border-ink-700 py-2.5 text-sm font-medium text-ink-300 transition hover:bg-ink-800"
            >
              Отмена
            </button>
            <button
              type="submit"
              data-testid="trade-submit"
              className="flex-1 rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.98]"
            >
              {initial ? 'Сохранить' : mergeTarget ? 'Усреднить позицию' : 'Добавить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
