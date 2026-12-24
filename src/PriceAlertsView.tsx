import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  conditionLabelKey,
  parseTargetPricesInput,
  type PriceAlertAssetClass,
  type PriceAlertCondition,
  type PriceAlertRule,
  type TelegramBotConfig,
} from '@/priceAlertTypes';
import { ensureTelegramBotsFileSynced, loadTelegramBots } from '@/telegramBotStorage';
import { loadPriceAlerts, savePriceAlerts } from '@/priceAlertsStorage';
import { LITE_MAX_PRICE_ALERT_RULES } from '@/lite/liteConfig';
import {
  fetchPriceAlertQuoteUsd,
  searchCryptoForAlerts,
  searchStockForAlerts,
  type CryptoSearchCoin,
  type StockSearchHit,
} from '@/priceAlertApi';
import { usePreferences } from '@/PreferencesContext';
import { usePageVisible } from '@/usePageVisible';
import { formatPrice } from '@/types';
import { ModalPortal } from '@/ModalPortal';
import { useAppData } from '@/AppDataContext';
import PortfolioRiskPanel from '@/PortfolioRiskPanel';

const ASSET_CLASSES: PriceAlertAssetClass[] = ['crypto', 'stock', 'commodity'];
const RULES_REFRESH_MS = 60_000;
const MAX_TARGET_PRICES = 24;
const COMMODITY_PRESETS = ['GOLD', 'SILVER', 'OIL', 'BRENT', 'COPPER', 'NATGAS'] as const;

const ALERT_FIELD_CLASS =
  'fluent-focus w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none transition placeholder:text-ink-500 focus:border-accent';

function ruleQuoteKey(rule: PriceAlertRule): string {
  return `${rule.assetClass}:${rule.quoteId}`;
}

function emptyForm(botId: string) {
  return {
    assetClass: 'crypto' as PriceAlertAssetClass,
    displaySymbol: '',
    quoteId: '',
    condition: 'reach' as PriceAlertCondition,
    targetPrices: [] as string[],
    botId,
    oneShot: false,
    cooldownMinutes: '60',
    note: '',
  };
}

export default memo(function PriceAlertsView() {
  const { t } = usePreferences();
  const { journalLive, trades } = useAppData();
  const [rules, setRules] = useState<PriceAlertRule[]>([]);
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm(''));
  const [search, setSearch] = useState('');
  const [searchHits, setSearchHits] = useState<CryptoSearchCoin[]>([]);
  const [stockHits, setStockHits] = useState<StockSearchHit[]>([]);
  const [quotePreview, setQuotePreview] = useState<number | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [liveQuotes, setLiveQuotes] = useState<Record<string, number | null>>({});
  const [quotesRefreshing, setQuotesRefreshing] = useState(false);
  const [newPriceInput, setNewPriceInput] = useState('');
  const firstFieldRef = useRef<HTMLSelectElement | null>(null);
  const tickerFieldRef = useRef<HTMLInputElement | null>(null);
  const quoteReqIdRef = useRef(0);
  const formOpenRef = useRef(false);
  formOpenRef.current = formOpen;
  const pageVisible = usePageVisible();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await ensureTelegramBotsFileSynced();
      const [r, b] = await Promise.all([loadPriceAlerts(), loadTelegramBots()]);
      setRules(r);
      setBots(b);
      setForm((f) => (!f.botId && b[0] ? { ...f, botId: b[0].id } : f));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyLiveQuotesFromRules = useCallback((next: PriceAlertRule[]) => {
    const quotes: Record<string, number | null> = {};
    for (const rule of next) {
      const key = ruleQuoteKey(rule);
      if (rule.lastPrice != null && Number.isFinite(rule.lastPrice)) {
        quotes[key] = rule.lastPrice;
      }
    }
    setLiveQuotes(quotes);
  }, []);

  useEffect(() => {
    applyLiveQuotesFromRules(rules);
  }, [rules, applyLiveQuotesFromRules]);

  // Server priceAlertsEngine owns quote polling — UI only reloads rules (lastPrice).
  // Skip while the create/edit modal is open so re-renders cannot steal input focus.
  // Pause interval while the tab is hidden (usePageVisible).
  useEffect(() => {
    if (!pageVisible) return;
    let cancelled = false;
    const pullRules = async () => {
      if (formOpenRef.current) return;
      setQuotesRefreshing(true);
      try {
        const next = await loadPriceAlerts();
        if (cancelled || formOpenRef.current) return;
        setRules(next);
      } finally {
        if (!cancelled) setQuotesRefreshing(false);
      }
    };

    const timer = window.setInterval(() => void pullRules(), RULES_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pageVisible]);

  useEffect(() => {
    if (form.assetClass !== 'crypto') {
      setSearchHits([]);
      return;
    }
    const q = search.trim();
    if (q.length < 2) {
      setSearchHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchCryptoForAlerts(q).then(setSearchHits);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, form.assetClass]);

  useEffect(() => {
    if (form.assetClass !== 'stock') {
      setStockHits([]);
      return;
    }
    const q = search.trim();
    if (q.length < 1) {
      setStockHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchStockForAlerts(q).then(setStockHits);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, form.assetClass]);

  const botById = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);

  async function persist(next: PriceAlertRule[]) {
    setRules(next);
    await savePriceAlerts(next);
  }

  function parseFormTargetPrices(levels: string[]): number[] | null {
    const nums: number[] = [];
    for (const s of levels) {
      const one = parseTargetPricesInput(s);
      if (!one || one.length !== 1) return null;
      nums.push(one[0]);
    }
    if (nums.length === 0) return null;
    const unique = [...new Set(nums)].sort((a, b) => b - a);
    if (unique.length > MAX_TARGET_PRICES) return null;
    return unique;
  }

  function addPriceLevel() {
    setFormError(null);
    const one = parseTargetPricesInput(newPriceInput);
    if (!one || one.length !== 1) {
      setFormError(t('priceAlerts.invalidPriceSingle'));
      return;
    }
    const value = one[0];
    const exists = form.targetPrices.some((s) => {
      const p = parseTargetPricesInput(s);
      return p?.[0] === value;
    });
    if (exists) {
      setFormError(t('priceAlerts.duplicatePrice'));
      return;
    }
    if (form.targetPrices.length >= MAX_TARGET_PRICES) {
      setFormError(t('priceAlerts.tooManyPrices', { n: MAX_TARGET_PRICES }));
      return;
    }
    setForm((f) => ({
      ...f,
      targetPrices: [...f.targetPrices, String(value)].sort(
        (a, b) => Number(b.replace(',', '.')) - Number(a.replace(',', '.')),
      ),
    }));
    setNewPriceInput('');
  }

  function removePriceLevel(index: number) {
    setForm((f) => ({
      ...f,
      targetPrices: f.targetPrices.filter((_, i) => i !== index),
    }));
  }

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm(bots[0]?.id ?? ''));
    setSearch('');
    setQuotePreview(null);
    setQuoteError(null);
    setQuoteLoading(false);
    setNewPriceInput('');
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(rule: PriceAlertRule) {
    setEditingId(rule.id);
    setForm({
      assetClass: rule.assetClass,
      displaySymbol: rule.displaySymbol,
      quoteId: rule.quoteId,
      condition: rule.condition,
      targetPrices: [...rule.targetPrices]
        .sort((a, b) => b - a)
        .map((p) => String(p)),
      botId: rule.botId,
      oneShot: rule.oneShot,
      cooldownMinutes: String(rule.cooldownMinutes),
      note: rule.note ?? '',
    });
    setSearch('');
    setQuotePreview(null);
    setQuoteError(null);
    setQuoteLoading(false);
    setNewPriceInput('');
    setFormError(null);
    setFormOpen(true);
  }

  useEffect(() => {
    if (!formOpen) return;
    // Electron/Windows: force BrowserWindow keyboard focus (Print Screen used to "unstick" this).
    try {
      window.focus();
    } catch {
      /* ignore */
    }
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const target =
          form.assetClass === 'crypto' || form.assetClass === 'stock'
            ? tickerFieldRef.current
            : form.assetClass === 'commodity'
              ? tickerFieldRef.current
              : firstFieldRef.current;
        (target ?? firstFieldRef.current)?.focus({ preventScroll: true });
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [formOpen, editingId, form.assetClass]);

  // While modal is open, drop AppShell's stacking context so portaled inputs receive hits/keys.
  useEffect(() => {
    if (!formOpen) return;
    document.body.dataset.priceAlertModal = '1';
    return () => {
      delete document.body.dataset.priceAlertModal;
    };
  }, [formOpen]);

  async function resolveQuotePreview(override?: {
    assetClass?: PriceAlertAssetClass;
    quoteId?: string;
    displaySymbol?: string;
  }) {
    const assetClass = override?.assetClass ?? form.assetClass;
    const displaySymbol = (override?.displaySymbol ?? form.displaySymbol).trim();
    const quoteId =
      override?.quoteId?.trim() ||
      (assetClass === 'crypto' && form.quoteId ? form.quoteId : displaySymbol);
    if (!quoteId) {
      setQuoteError(t('priceAlerts.needSymbol'));
      setQuotePreview(null);
      return;
    }
    const reqId = ++quoteReqIdRef.current;
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const price = await fetchPriceAlertQuoteUsd(
        assetClass,
        quoteId,
        displaySymbol || undefined,
      );
      if (reqId !== quoteReqIdRef.current) return;
      setQuotePreview(price);
      if (price == null || !(price > 0)) {
        setQuoteError(t('priceAlerts.quoteUnavailable'));
      }
    } catch {
      if (reqId !== quoteReqIdRef.current) return;
      setQuotePreview(null);
      setQuoteError(t('priceAlerts.quoteUnavailable'));
    } finally {
      if (reqId === quoteReqIdRef.current) setQuoteLoading(false);
    }
  }

  function pickCommodity(sym: string) {
    setForm((f) => ({
      ...f,
      displaySymbol: sym,
      quoteId: sym,
    }));
    setQuotePreview(null);
    setQuoteError(null);
    void resolveQuotePreview({
      assetClass: 'commodity',
      quoteId: sym,
      displaySymbol: sym,
    });
  }

  function normalizeCommodityTicker(raw: string): string {
    return raw.toUpperCase().replace(/[^A-Z0-9=.-]/g, '').slice(0, 24);
  }

  async function handleSave() {
    setFormError(null);
    const targetPrices = parseFormTargetPrices(form.targetPrices);
    if (!form.botId || !botById.has(form.botId)) {
      setFormError(t('priceAlerts.needBot'));
      return;
    }
    const displaySymbol = form.displaySymbol.trim().toUpperCase();
    let quoteId = form.quoteId.trim();
    if (form.assetClass === 'crypto') {
      if (!quoteId) {
        setFormError(t('priceAlerts.needCryptoPick'));
        return;
      }
    } else if (!displaySymbol) {
      setFormError(t('priceAlerts.needSymbol'));
      return;
    } else {
      quoteId = displaySymbol;
    }
    if (!targetPrices) {
      setFormError(t('priceAlerts.invalidPrices'));
      return;
    }

    const prev = editingId ? rules.find((r) => r.id === editingId) : null;
    const norm = (arr: number[]) => [...arr].sort((a, b) => a - b).join(',');
    const pricesChanged = prev != null && norm(prev.targetPrices) !== norm(targetPrices);

    const cooldown = Number(form.cooldownMinutes);
    const base: PriceAlertRule = {
      id: editingId ?? crypto.randomUUID(),
      enabled: true,
      botId: form.botId,
      assetClass: form.assetClass,
      quoteId,
      displaySymbol: displaySymbol || quoteId.toUpperCase(),
      condition: form.condition,
      targetPrices,
      triggeredPrices: pricesChanged ? [] : (prev?.triggeredPrices ?? []),
      cooldownMinutes: Number.isFinite(cooldown) ? cooldown : 60,
      oneShot: form.oneShot,
      createdAt: prev?.createdAt ?? new Date().toISOString(),
      note: form.note.trim() || undefined,
      lastPrice: prev?.lastPrice ?? null,
      lastTriggeredAt: pricesChanged ? null : (prev?.lastTriggeredAt ?? null),
    };

    if (!base.displaySymbol) {
      base.displaySymbol = quoteId.toUpperCase();
    }

    if (!editingId && rules.length >= LITE_MAX_PRICE_ALERT_RULES) {
      setFormError(t('lite.limits.priceAlerts', { max: LITE_MAX_PRICE_ALERT_RULES }));
      return;
    }

    const next = editingId
      ? rules.map((r) => (r.id === editingId ? { ...r, ...base, id: r.id } : r))
      : [...rules, { ...base, lastPrice: null, triggeredPrices: [] }];
    await persist(next);
    setFormOpen(false);
  }

  async function toggleEnabled(rule: PriceAlertRule) {
    await persist(rules.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)));
  }

  async function resetTriggered(rule: PriceAlertRule) {
    await persist(
      rules.map((r) =>
        r.id === rule.id
          ? { ...r, triggeredPrices: [], lastTriggeredAt: null }
          : r,
      ),
    );
  }

  async function handleDelete(rule: PriceAlertRule) {
    if (!window.confirm(t('priceAlerts.deleteConfirm', { symbol: rule.displaySymbol }))) return;
    await persist(rules.filter((r) => r.id !== rule.id));
  }

  function pickCrypto(coin: CryptoSearchCoin) {
    setForm((f) => ({
      ...f,
      quoteId: coin.id,
      displaySymbol: coin.symbol,
    }));
    setSearch(`${coin.symbol} — ${coin.name}`);
    setSearchHits([]);
    void resolveQuotePreview({
      assetClass: 'crypto',
      quoteId: coin.id,
      displaySymbol: coin.symbol,
    });
  }

  function pickStock(hit: StockSearchHit) {
    const symbol = hit.symbol.trim().toUpperCase();
    setForm((f) => ({
      ...f,
      quoteId: symbol,
      displaySymbol: symbol,
    }));
    setSearch(`${symbol} — ${hit.name}`);
    setStockHits([]);
    void resolveQuotePreview({
      assetClass: 'stock',
      quoteId: symbol,
      displaySymbol: symbol,
    });
  }

  if (loading && !formOpen) {
    return <p className="py-12 text-center text-sm text-ink-500">{t('priceAlerts.loading')}</p>;
  }

  return (
    <div className="space-y-5">
      {bots.length === 0 && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          {t('priceAlerts.noBotsHint')}
        </div>
      )}

      <PortfolioRiskPanel live={journalLive} trades={trades} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-500">{t('priceAlerts.pollHint')}</p>
        <button
          type="button"
          disabled={bots.length === 0}
          onClick={openCreate}
          className="fluent-focus flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 disabled:opacity-40"
        >
          <Plus size={16} />
          {t('priceAlerts.add')}
        </button>
      </div>

      {rules.length === 0 ? (
        <div className="rounded-xl border border-ink-800 bg-ink-900 px-6 py-12 text-center">
          <Bell className="mx-auto text-ink-600" size={28} />
          <p className="mt-3 text-sm text-ink-400">{t('priceAlerts.empty')}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-ink-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink-800 bg-ink-900 text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-3 py-2">{t('priceAlerts.colAsset')}</th>
                <th className="px-3 py-2">{t('priceAlerts.colCurrentPrice')}</th>
                <th className="px-3 py-2">{t('priceAlerts.colCondition')}</th>
                <th className="px-3 py-2">{t('priceAlerts.colBot')}</th>
                <th className="px-3 py-2">{t('priceAlerts.colStatus')}</th>
                <th className="px-3 py-2 text-right">{t('priceAlerts.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-b border-ink-800/80 bg-ink-950/40">
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-ink-100">{rule.displaySymbol}</span>
                    <span className="ml-2 text-xs text-ink-600">{rule.assetClass}</span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-sm text-ink-200">
                    {(() => {
                      const key = ruleQuoteKey(rule);
                      const live = liveQuotes[key];
                      if (live != null && live > 0) return formatPrice(live);
                      if (quotesRefreshing && !(key in liveQuotes)) {
                        return <span className="text-ink-600">…</span>;
                      }
                      if (
                        rule.lastPrice != null &&
                        Number.isFinite(rule.lastPrice) &&
                        rule.lastPrice > 0
                      ) {
                        return (
                          <span
                            className="text-ink-400"
                            title={t('priceAlerts.lastEnginePrice')}
                          >
                            {formatPrice(rule.lastPrice)}
                          </span>
                        );
                      }
                      return (
                        <span className="text-ink-600" title={t('priceAlerts.quoteUnavailable')}>
                          —
                        </span>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-2.5 text-ink-300">
                    <span className="text-xs text-ink-500">{t(conditionLabelKey(rule.condition))}</span>
                    <p className="mt-0.5 font-mono text-sm">
                      {rule.targetPrices.map((p) => formatPrice(p)).join(' · ')}
                    </p>
                    {rule.triggeredPrices.length > 0 && (
                      <p className="mt-0.5 text-[11px] text-ink-600">
                        {t('priceAlerts.levelsDone', {
                          n: rule.triggeredPrices.length,
                          total: rule.targetPrices.length,
                        })}
                        {' · '}
                        <button
                          type="button"
                          onClick={() => void resetTriggered(rule)}
                          className="text-accent underline-offset-2 hover:underline"
                        >
                          {t('priceAlerts.resetTriggered')}
                        </button>
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-ink-300">
                    {botById.get(rule.botId)?.name ?? '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => void toggleEnabled(rule)}
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        rule.enabled
                          ? 'bg-positive/15 text-positive'
                          : 'bg-ink-800 text-ink-500'
                      }`}
                    >
                      {rule.enabled ? t('priceAlerts.statusOn') : t('priceAlerts.statusOff')}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      className="fluent-focus mr-1 rounded p-1 text-ink-500 hover:text-ink-200"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(rule)}
                      className="fluent-focus rounded p-1 text-ink-500 hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            style={{ pointerEvents: 'auto', isolation: 'isolate' }}
          >
            <button
              type="button"
              aria-label="Close"
              className="absolute inset-0 bg-black/60"
              style={{ pointerEvents: 'auto' }}
              onClick={() => setFormOpen(false)}
            />
            <div
              className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-xl"
              style={{ pointerEvents: 'auto' }}
              role="dialog"
              aria-modal="true"
              tabIndex={-1}
              onMouseDown={() => {
                try {
                  window.focus();
                } catch {
                  /* ignore */
                }
              }}
            >
            <h2 className="text-lg font-semibold text-ink-100">
              {editingId ? t('priceAlerts.editTitle') : t('priceAlerts.addTitle')}
            </h2>

            <div className="mt-4 space-y-3">
              <label className="block text-xs text-ink-500">{t('priceAlerts.fieldBot')}</label>
              <select
                ref={(el) => {
                  firstFieldRef.current = el;
                }}
                value={form.botId}
                onChange={(e) => setForm((f) => ({ ...f, botId: e.target.value }))}
                className={ALERT_FIELD_CLASS}
              >
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>

              <label className="block text-xs text-ink-500">{t('priceAlerts.fieldClass')}</label>
              <select
                value={form.assetClass}
                onChange={(e) => {
                  setSearch('');
                  setQuotePreview(null);
                  setQuoteError(null);
                  setForm((f) => ({
                    ...f,
                    assetClass: e.target.value as PriceAlertAssetClass,
                    quoteId: '',
                    displaySymbol: '',
                  }));
                }}
                className={ALERT_FIELD_CLASS}
              >
                {ASSET_CLASSES.map((c) => (
                  <option key={c} value={c}>{t(`priceAlerts.class.${c}`)}</option>
                ))}
              </select>

              {form.assetClass === 'crypto' ? (
                <>
                  <label className="block text-xs text-ink-500">{t('priceAlerts.fieldSearch')}</label>
                  <input
                    ref={tickerFieldRef}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('priceAlerts.searchPlaceholder')}
                    className={ALERT_FIELD_CLASS}
                    autoComplete="off"
                    autoFocus
                  />
                  {searchHits.length > 0 && (
                    <ul className="max-h-40 overflow-y-auto rounded-lg border border-ink-700 bg-ink-950">
                      {searchHits.map((coin) => (
                        <li key={coin.id}>
                          <button
                            type="button"
                            onClick={() => pickCrypto(coin)}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-ink-850"
                          >
                            <span className="font-medium">{coin.symbol}</span>{' '}
                            <span className="text-ink-500">{coin.name}</span>
                            <span className="mt-0.5 block text-[11px] text-ink-600">
                              {coin.marketCapRank != null
                                ? `#${coin.marketCapRank} · `
                                : ''}
                              {coin.id}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : form.assetClass === 'stock' ? (
                <>
                  <label className="block text-xs text-ink-500">{t('priceAlerts.fieldStockSearch')}</label>
                  <input
                    ref={tickerFieldRef}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('priceAlerts.stockSearchPlaceholder')}
                    className={ALERT_FIELD_CLASS}
                    autoComplete="off"
                    autoFocus
                  />
                  {stockHits.length > 0 && (
                    <ul className="max-h-40 overflow-y-auto rounded-lg border border-ink-700 bg-ink-950">
                      {stockHits.map((hit) => (
                        <li key={hit.symbol}>
                          <button
                            type="button"
                            onClick={() => pickStock(hit)}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-ink-850"
                          >
                            <span className="font-mono font-medium">{hit.symbol}</span>{' '}
                            <span className="text-ink-500">{hit.name}</span>
                            {hit.exchange && (
                              <span className="ml-1 text-[11px] text-ink-600">{hit.exchange}</span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <>
                  <label className="block text-xs text-ink-500">{t('priceAlerts.fieldSymbol')}</label>
                  <input
                    ref={tickerFieldRef}
                    value={form.displaySymbol}
                    onChange={(e) => {
                      const next = normalizeCommodityTicker(e.target.value);
                      setForm((f) => ({
                        ...f,
                        displaySymbol: next,
                        quoteId: next,
                      }));
                    }}
                    placeholder="SILVER"
                    className={`${ALERT_FIELD_CLASS} font-mono`}
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {COMMODITY_PRESETS.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => pickCommodity(sym)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-mono ${
                          form.displaySymbol === sym
                            ? 'border-accent bg-accent/10 text-accent'
                            : 'border-ink-700 text-ink-400 hover:border-ink-500 hover:text-ink-200'
                        }`}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={quoteLoading}
                  onClick={() => void resolveQuotePreview()}
                  className="rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/20 disabled:opacity-50"
                >
                  {quoteLoading ? '…' : t('priceAlerts.checkPrice')}
                </button>
                {quotePreview != null && quotePreview > 0 ? (
                  <span className="text-xs font-medium text-ink-200">
                    {t('priceAlerts.currentPrice')}:{' '}
                    <span className="font-mono text-success">{formatPrice(quotePreview)}</span>
                  </span>
                ) : null}
                {quoteError ? (
                  <span className="text-xs text-warning">{quoteError}</span>
                ) : null}
              </div>

              <label className="block text-xs text-ink-500">{t('priceAlerts.fieldCondition')}</label>
              <select
                value={form.condition}
                onChange={(e) =>
                  setForm((f) => ({ ...f, condition: e.target.value as PriceAlertCondition }))
                }
                className={ALERT_FIELD_CLASS}
              >
                <option value="reach">{t('priceAlerts.reach')}</option>
                <option value="above">{t('priceAlerts.above')}</option>
                <option value="below">{t('priceAlerts.below')}</option>
              </select>
              <p className="text-[11px] text-ink-600">{t('priceAlerts.reachHint')}</p>

              <label className="block text-xs text-ink-500">{t('priceAlerts.fieldTargets')}</label>
              <div className="flex gap-2">
                <input
                  value={newPriceInput}
                  onChange={(e) => setNewPriceInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPriceLevel();
                    }
                  }}
                  inputMode="decimal"
                  placeholder={t('priceAlerts.targetInputPlaceholder')}
                  className={`min-w-0 flex-1 ${ALERT_FIELD_CLASS} font-mono`}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={addPriceLevel}
                  className="fluent-focus flex shrink-0 items-center gap-1 rounded-lg border border-ink-600 px-3 py-2 text-sm text-ink-200 hover:bg-ink-850"
                >
                  <Plus size={15} />
                  {t('priceAlerts.addPriceLevel')}
                </button>
              </div>
              {form.targetPrices.length > 0 && (
                <ul className="mt-2 space-y-1.5 rounded-lg border border-ink-800 bg-ink-950/60 p-2">
                  {form.targetPrices.map((level, index) => {
                    const parsed = parseTargetPricesInput(level);
                    const label =
                      parsed?.[0] != null ? formatPrice(parsed[0]) : level;
                    return (
                      <li
                        key={`${level}-${index}`}
                        className="flex items-center justify-between gap-2 rounded-md bg-ink-900/80 px-2.5 py-1.5"
                      >
                        <span className="font-mono text-sm text-ink-100">{label}</span>
                        <button
                          type="button"
                          onClick={() => removePriceLevel(index)}
                          className="fluent-focus rounded p-1 text-ink-500 hover:text-danger"
                          aria-label={t('priceAlerts.removePriceLevel')}
                        >
                          <X size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <label className="flex items-center gap-2 text-sm text-ink-300">
                <input
                  type="checkbox"
                  checked={form.oneShot}
                  onChange={(e) => setForm((f) => ({ ...f, oneShot: e.target.checked }))}
                />
                {t('priceAlerts.oneShot')}
              </label>

              {formError && <p className="text-xs text-danger">{formError}</p>}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-300"
              >
                {t('notepad.cancelEdit')}
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950"
              >
                {t('notepad.save')}
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
});
