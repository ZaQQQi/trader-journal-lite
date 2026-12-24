import { memo, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  calcTakeProfitLevels,
  estimateLiquidationPrice,
  formatCalcNumber,
  gainUsdFromTpPrice,
  lossUsdFromStopPrice,
  marginFromNotional,
  maxNotionalFromEquity,
  parseCalcNumber,
  quantityFromNotional,
  stopPriceFromLossUsd,
  tpPriceFromGainUsd,
  type LiquidationMode,
  type TradeSide,
} from '@/calculatorsDomain';
import { usePreferences } from '@/PreferencesContext';
import { formatMoney, formatPrice } from '@/types';

const SIZE_PRESETS = [0, 25, 50, 75, 100] as const;

function formatQty(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
  return n.toLocaleString(undefined, { maximumFractionDigits: 8 });
}

function PanelInput({
  label,
  value,
  onChange,
  suffix,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  placeholder?: string;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      {label ? <span className="text-[11px] text-ink-500">{label}</span> : null}
      <div className="relative">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2.5 pr-14 text-sm text-ink-100 outline-none focus:border-accent"
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-ink-500">
            {suffix}
          </span>
        ) : null}
      </div>
    </label>
  );
}

function SummaryRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'long' | 'short' | 'accent';
}) {
  const valueClass =
    tone === 'long'
      ? 'text-emerald-300'
      : tone === 'short'
        ? 'text-rose-300'
        : tone === 'accent'
          ? 'text-accent'
          : 'text-ink-100';
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-xs text-ink-500">{label}</span>
      <span className={`text-sm font-medium tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}

function syncLossGainFromPrices(args: {
  side: TradeSide;
  entry: number;
  quantity: number;
  slPrice: string;
  tpPrice: string;
  setLossUsd: (v: string) => void;
  setGainUsd: (v: string) => void;
}) {
  const sl = parseCalcNumber(args.slPrice);
  const tp = parseCalcNumber(args.tpPrice);
  if (sl != null) {
    const loss = lossUsdFromStopPrice({
      side: args.side,
      entry: args.entry,
      quantity: args.quantity,
      stopLoss: sl,
    });
    if (loss != null) args.setLossUsd(formatCalcNumber(loss, 2));
  }
  if (tp != null) {
    const gain = gainUsdFromTpPrice({
      side: args.side,
      entry: args.entry,
      quantity: args.quantity,
      takeProfit: tp,
    });
    if (gain != null) args.setGainUsd(formatCalcNumber(gain, 2));
  }
}

export default memo(function CalculatorsView() {
  const { t } = usePreferences();

  const [side, setSide] = useState<TradeSide>('long');
  const [equity, setEquity] = useState('10000');
  const [entry, setEntry] = useState('2500');
  const [leverage, setLeverage] = useState('5');
  const [sizeUsd, setSizeUsd] = useState('500');
  const [sizePct, setSizePct] = useState(5);
  const [tpslEnabled, setTpslEnabled] = useState(true);
  const [liqMode, setLiqMode] = useState<LiquidationMode>('margin');
  const [slPrice, setSlPrice] = useState('2450');
  const [lossUsd, setLossUsd] = useState('20');
  const [tpPrice, setTpPrice] = useState('2650');
  const [gainUsd, setGainUsd] = useState('80');

  const equityN = parseCalcNumber(equity);
  const entryN = parseCalcNumber(entry);
  const levN = parseCalcNumber(leverage) ?? 1;
  const sizeN = parseCalcNumber(sizeUsd);
  const slN = parseCalcNumber(slPrice);
  const lossN = parseCalcNumber(lossUsd);
  const gainN = parseCalcNumber(gainUsd);

  const maxNotional = useMemo(() => {
    if (equityN == null) return null;
    return maxNotionalFromEquity(equityN, levN);
  }, [equityN, levN]);

  const quantity = useMemo(() => {
    if (sizeN == null || entryN == null) return null;
    return quantityFromNotional(sizeN, entryN);
  }, [sizeN, entryN]);

  const margin = useMemo(() => {
    if (sizeN == null) return null;
    return marginFromNotional(sizeN, levN);
  }, [sizeN, levN]);

  const liqCollateral =
    liqMode === 'equity' ? equityN : margin;

  const liqPrice = useMemo(() => {
    if (entryN == null || quantity == null || liqCollateral == null) return null;
    return estimateLiquidationPrice({
      side,
      entry: entryN,
      quantity,
      collateralUsd: liqCollateral,
    });
  }, [side, entryN, quantity, liqCollateral]);

  const tpLevels = useMemo(() => {
    if (!tpslEnabled || entryN == null || slN == null) return null;
    return calcTakeProfitLevels({
      entry: entryN,
      stopLoss: slN,
      quantity: quantity ?? undefined,
    });
  }, [tpslEnabled, entryN, slN, quantity]);

  const riskReward =
    lossN != null && gainN != null && lossN > 0 ? gainN / lossN : null;

  function applySizePct(pct: number) {
    setSizePct(pct);
    if (maxNotional == null) return;
    const next = (maxNotional * pct) / 100;
    setSizeUsd(formatCalcNumber(next, 2));
    const e = parseCalcNumber(entry);
    const q = e != null ? quantityFromNotional(next, e) : null;
    if (e == null || q == null) return;
    syncLossGainFromPrices({
      side,
      entry: e,
      quantity: q,
      slPrice,
      tpPrice,
      setLossUsd,
      setGainUsd,
    });
  }

  function onSizeUsdChange(raw: string) {
    setSizeUsd(raw);
    const size = parseCalcNumber(raw);
    if (size != null && maxNotional != null && maxNotional > 0) {
      setSizePct(Math.max(0, Math.min(100, Math.round((size / maxNotional) * 100))));
    }
    const e = parseCalcNumber(entry);
    if (size == null || e == null) return;
    const q = quantityFromNotional(size, e);
    if (q == null) return;
    syncLossGainFromPrices({
      side,
      entry: e,
      quantity: q,
      slPrice,
      tpPrice,
      setLossUsd,
      setGainUsd,
    });
  }

  function onSlPriceChange(raw: string) {
    setSlPrice(raw);
    const sl = parseCalcNumber(raw);
    const e = parseCalcNumber(entry);
    if (sl == null || e == null || quantity == null) return;
    const loss = lossUsdFromStopPrice({ side, entry: e, quantity, stopLoss: sl });
    if (loss != null) setLossUsd(formatCalcNumber(loss, 2));
  }

  function onLossUsdChange(raw: string) {
    setLossUsd(raw);
    const loss = parseCalcNumber(raw);
    const e = parseCalcNumber(entry);
    if (loss == null || e == null || quantity == null) return;
    const sl = stopPriceFromLossUsd({ side, entry: e, quantity, lossUsd: loss });
    if (sl != null) setSlPrice(formatCalcNumber(sl, 4));
  }

  function onTpPriceChange(raw: string) {
    setTpPrice(raw);
    const tp = parseCalcNumber(raw);
    const e = parseCalcNumber(entry);
    if (tp == null || e == null || quantity == null) return;
    const gain = gainUsdFromTpPrice({ side, entry: e, quantity, takeProfit: tp });
    if (gain != null) setGainUsd(formatCalcNumber(gain, 2));
  }

  function onGainUsdChange(raw: string) {
    setGainUsd(raw);
    const gain = parseCalcNumber(raw);
    const e = parseCalcNumber(entry);
    if (gain == null || e == null || quantity == null) return;
    const tp = tpPriceFromGainUsd({ side, entry: e, quantity, gainUsd: gain });
    if (tp != null) setTpPrice(formatCalcNumber(tp, 4));
  }

  function onSideChange(next: TradeSide) {
    setSide(next);
    const e = parseCalcNumber(entry);
    if (e == null || quantity == null) return;
    const loss = parseCalcNumber(lossUsd);
    const gain = parseCalcNumber(gainUsd);
    if (loss != null) {
      const sl = stopPriceFromLossUsd({ side: next, entry: e, quantity, lossUsd: loss });
      if (sl != null) setSlPrice(formatCalcNumber(sl, 4));
    }
    if (gain != null) {
      const tp = tpPriceFromGainUsd({ side: next, entry: e, quantity, gainUsd: gain });
      if (tp != null) setTpPrice(formatCalcNumber(tp, 4));
    }
  }

  function loadExample() {
    setSide('long');
    setEquity('10000');
    setEntry('2500');
    setLeverage('5');
    setSizeUsd('500');
    setSizePct(5);
    setTpslEnabled(true);
    setSlPrice('2450');
    setLossUsd('20');
    setTpPrice('2650');
    setGainUsd('80');
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section className="rounded-xl border border-ink-800 bg-ink-900 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-700 bg-ink-850 text-accent">
              <Calculator size={15} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink-100">{t('calculators.hlTitle')}</h2>
              <p className="text-[11px] text-ink-500">{t('calculators.hlHint')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadExample}
            className="fluent-focus rounded-md border border-ink-700 px-2.5 py-1 text-[11px] text-ink-300 hover:border-accent/40 hover:text-accent"
          >
            {t('calculators.loadExample')}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSideChange('long')}
            className={`fluent-focus rounded-lg py-2.5 text-sm font-semibold transition ${
              side === 'long'
                ? 'bg-emerald-500 text-ink-950'
                : 'border border-ink-700 bg-ink-950 text-ink-400 hover:text-ink-200'
            }`}
          >
            {t('calculators.buyLong')}
          </button>
          <button
            type="button"
            onClick={() => onSideChange('short')}
            className={`fluent-focus rounded-lg py-2.5 text-sm font-semibold transition ${
              side === 'short'
                ? 'bg-rose-500 text-white'
                : 'border border-ink-700 bg-ink-950 text-ink-400 hover:text-ink-200'
            }`}
          >
            {t('calculators.sellShort')}
          </button>
        </div>

        <div className="mt-4 space-y-1 text-xs">
          <div className="flex justify-between gap-2 text-ink-500">
            <span>{t('calculators.available')}</span>
            <span className="tabular-nums text-ink-200">
              {equityN != null ? `${formatMoney(equityN)} USDC` : '—'}
            </span>
          </div>
          <div className="flex justify-between gap-2 text-ink-500">
            <span>{t('calculators.maxNotional')}</span>
            <span className="tabular-nums text-ink-200">
              {maxNotional != null ? `${formatMoney(maxNotional)} USDC` : '—'}
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <PanelInput
              label={t('calculators.equity')}
              value={equity}
              onChange={setEquity}
              suffix="USDC"
              placeholder="10000"
            />
            <PanelInput
              label={t('calculators.leverage')}
              value={leverage}
              onChange={setLeverage}
              suffix="x"
              placeholder="5"
            />
          </div>

          <PanelInput
            label={t('calculators.entry')}
            value={entry}
            onChange={setEntry}
            suffix="USD"
            placeholder="2500"
          />

          <div>
            <PanelInput
              label={t('calculators.sizeUsd')}
              value={sizeUsd}
              onChange={onSizeUsdChange}
              suffix="USDC"
              placeholder="500"
            />
            <div className="mt-3 flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={sizePct}
                onChange={(e) => applySizePct(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-teal-400"
              />
              <span className="w-12 shrink-0 rounded-md border border-ink-700 bg-ink-950 px-2 py-1 text-center text-xs tabular-nums text-ink-300">
                {sizePct}%
              </span>
            </div>
            <div className="mt-2 flex justify-between gap-1">
              {SIZE_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applySizePct(pct)}
                  className={`fluent-focus flex-1 rounded-md border py-1 text-[10px] ${
                    sizePct === pct
                      ? 'border-accent/50 bg-accent/10 text-accent'
                      : 'border-ink-800 text-ink-500 hover:border-ink-600 hover:text-ink-300'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-ink-300">
          <input
            type="checkbox"
            checked={tpslEnabled}
            onChange={(e) => setTpslEnabled(e.target.checked)}
            className="rounded border-ink-600"
          />
          {t('calculators.tpslToggle')}
        </label>

        {tpslEnabled ? (
          <div className="mt-3 space-y-3 rounded-lg border border-ink-800 bg-ink-950/50 p-3">
            <div className="flex flex-wrap gap-2">
              <PanelInput
                label={t('calculators.tpPrice')}
                value={tpPrice}
                onChange={onTpPriceChange}
                placeholder="0.00"
              />
              <PanelInput
                label={t('calculators.gainUsd')}
                value={gainUsd}
                onChange={onGainUsdChange}
                suffix="$"
                placeholder="0"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <PanelInput
                label={t('calculators.slPrice')}
                value={slPrice}
                onChange={onSlPriceChange}
                placeholder="0.00"
              />
              <PanelInput
                label={t('calculators.lossUsd')}
                value={lossUsd}
                onChange={onLossUsdChange}
                suffix="$"
                placeholder="0"
              />
            </div>
            <p className="text-[11px] leading-snug text-ink-600">{t('calculators.tpslSyncHint')}</p>
          </div>
        ) : null}

        <div
          className={`mt-4 w-full rounded-lg py-3 text-center text-sm font-semibold ${
            side === 'long' ? 'bg-emerald-500/90 text-ink-950' : 'bg-rose-500/90 text-white'
          }`}
        >
          {side === 'long' ? t('calculators.planLong') : t('calculators.planShort')}
        </div>

        <div className="mt-3 space-y-2 border-t border-ink-800 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-ink-500">{t('calculators.liquidation')}</span>
            <div className="grid grid-cols-2 gap-1 rounded-md border border-ink-700 bg-ink-950 p-0.5">
              <button
                type="button"
                onClick={() => setLiqMode('margin')}
                className={`fluent-focus rounded px-2 py-1 text-[11px] font-medium transition ${
                  liqMode === 'margin'
                    ? 'bg-ink-800 text-ink-100'
                    : 'text-ink-500 hover:text-ink-300'
                }`}
              >
                {t('calculators.liqFromMargin')}
              </button>
              <button
                type="button"
                onClick={() => setLiqMode('equity')}
                className={`fluent-focus rounded px-2 py-1 text-[11px] font-medium transition ${
                  liqMode === 'equity'
                    ? 'bg-ink-800 text-ink-100'
                    : 'text-ink-500 hover:text-ink-300'
                }`}
              >
                {t('calculators.liqFromEquity')}
              </button>
            </div>
          </div>
          <SummaryRow
            label={
              liqMode === 'margin'
                ? t('calculators.liqMarginHint')
                : t('calculators.liqEquityHint')
            }
            value={liqPrice != null ? formatPrice(liqPrice) : '—'}
            tone="short"
          />
        </div>
      </section>

      <section className="space-y-3">
        <div className="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <h3 className="text-sm font-semibold text-ink-100">{t('calculators.planTitle')}</h3>
          <p className="mt-1 text-xs text-ink-500">{t('calculators.planHint')}</p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-ink-800 bg-ink-950/40 px-3 py-2">
              <SummaryRow
                label={t('calculators.side')}
                value={side === 'long' ? t('calculators.sideLong') : t('calculators.sideShort')}
                tone={side}
              />
              <SummaryRow
                label={t('calculators.quantity')}
                value={quantity != null ? formatQty(quantity) : '—'}
                tone="accent"
              />
              <SummaryRow
                label={t('calculators.notional')}
                value={sizeN != null ? formatMoney(sizeN) : '—'}
              />
              <SummaryRow
                label={t('calculators.margin')}
                value={margin != null ? formatMoney(margin) : '—'}
                tone="accent"
              />
            </div>
            <div className="rounded-lg border border-ink-800 bg-ink-950/40 px-3 py-2">
              <SummaryRow
                label={t('calculators.lossUsd')}
                value={lossN != null ? formatMoney(lossN) : '—'}
                tone="short"
              />
              <SummaryRow
                label={t('calculators.gainUsd')}
                value={gainN != null ? formatMoney(gainN) : '—'}
                tone="long"
              />
              <SummaryRow
                label={t('calculators.rrRatio')}
                value={riskReward != null ? `1 : ${riskReward.toFixed(2)}` : '—'}
                tone="accent"
              />
              <SummaryRow
                label={t('calculators.riskPercentOfEquity')}
                value={
                  equityN != null && lossN != null && equityN > 0
                    ? `${((lossN / equityN) * 100).toFixed(2)}%`
                    : '—'
                }
              />
            </div>
          </div>
        </div>

        {tpslEnabled && tpLevels ? (
          <div className="rounded-xl border border-ink-800 bg-ink-900 p-4">
            <h3 className="text-sm font-semibold text-ink-100">{t('calculators.tpBlockTitle')}</h3>
            <p className="mt-1 text-xs text-ink-500">{t('calculators.tpBlockHint')}</p>
            <div className="mt-3 space-y-1">
              {tpLevels.levels.map((level) => {
                const label =
                  level.key === 'tp1'
                    ? t('calculators.tp1')
                    : level.key === 'tp2'
                      ? t('calculators.tp2')
                      : t('calculators.tp3');
                return (
                  <SummaryRow
                    key={level.key}
                    label={`${label} (${level.rMultiple}R)`}
                    value={
                      level.rewardAmount != null
                        ? `${formatPrice(level.price)} · ${formatMoney(level.rewardAmount)}`
                        : formatPrice(level.price)
                    }
                    tone="long"
                  />
                );
              })}
            </div>
            <button
              type="button"
              className="mt-3 text-[11px] text-accent underline underline-offset-2"
              onClick={() => {
                const tp1 = tpLevels.levels[0];
                if (!tp1) return;
                setTpPrice(formatCalcNumber(tp1.price, 4));
                if (tp1.rewardAmount != null) setGainUsd(formatCalcNumber(tp1.rewardAmount, 2));
              }}
            >
              {t('calculators.useTp1')}
            </button>
          </div>
        ) : null}

        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-4 py-3 text-xs leading-relaxed text-ink-500">
          {t('calculators.hlExplain')}
        </div>
      </section>
    </div>
  );
});
