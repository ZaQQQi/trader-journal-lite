import { useEffect, useMemo, useState } from 'react';
import {
  calculateRiskPosition,
  parseFlexibleNumber,
  type RiskSizingErrorCode,
  type RiskSizingMode,
} from '@/analytics/riskSizing';
import { usePreferences } from '@/PreferencesContext';
import { formatMoney, formatSizeInput, type TradeSide } from '@/types';

type Props = {
  side: TradeSide;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  onApply: (next: {
    stopLoss: number;
    takeProfit?: number;
    riskAmount: number;
    size: number;
    leverage?: number;
    margin?: number;
  }) => void;
};

const ERROR_I18N: Record<RiskSizingErrorCode, string> = {
  entry_required: 'tradeForm.riskErr_entry_required',
  entry_stop_required: 'tradeForm.riskErr_entry_stop_required',
  long_stop_below_entry: 'tradeForm.riskErr_long_stop_below_entry',
  short_stop_above_entry: 'tradeForm.riskErr_short_stop_above_entry',
  deposit_risk_pct: 'tradeForm.riskErr_deposit_risk_pct',
  risk_fixed: 'tradeForm.riskErr_risk_fixed',
  stop_distance: 'tradeForm.riskErr_stop_distance',
};

export default function TradeRiskCalculator({
  side,
  entryPrice,
  stopLoss,
  takeProfit,
  onApply,
}: Props) {
  const { t } = usePreferences();
  const [deposit, setDeposit] = useState('');
  const [mode, setMode] = useState<RiskSizingMode>('percent');
  const [riskPercent, setRiskPercent] = useState('1');
  const [riskFixed, setRiskFixed] = useState('');
  const [localStop, setLocalStop] = useState(
    stopLoss != null && stopLoss > 0 ? String(stopLoss) : '',
  );
  const [localTp, setLocalTp] = useState(
    takeProfit != null && takeProfit > 0 ? String(takeProfit) : '',
  );

  useEffect(() => {
    if (stopLoss != null && stopLoss > 0) {
      setLocalStop(String(stopLoss));
    }
  }, [stopLoss]);

  useEffect(() => {
    if (takeProfit != null && takeProfit > 0) {
      setLocalTp(String(takeProfit));
    }
  }, [takeProfit]);

  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent';
  const label = 'mb-1 block text-[11px] font-medium text-ink-400';

  const result = useMemo(() => {
    const dep = parseFlexibleNumber(deposit);
    const stop = parseFlexibleNumber(localStop);
    const tpRaw = parseFlexibleNumber(localTp);
    const tp = Number.isFinite(tpRaw) && tpRaw > 0 ? tpRaw : undefined;
    const pct = parseFlexibleNumber(riskPercent);
    const fixed = parseFlexibleNumber(riskFixed);
    return calculateRiskPosition({
      deposit: Number.isFinite(dep) ? dep : 0,
      mode,
      riskPercent: Number.isFinite(pct) ? pct : 0,
      riskFixed: Number.isFinite(fixed) ? fixed : 0,
      entryPrice,
      stopLoss: Number.isFinite(stop) ? stop : 0,
      takeProfit: tp,
      side,
    });
  }, [deposit, mode, riskPercent, riskFixed, entryPrice, localStop, localTp, side]);

  const errorKey = result.error ? ERROR_I18N[result.error] : null;

  return (
    <section
      className="rounded-xl border border-ink-700/80 bg-ink-900/50 p-3"
      data-testid="trade-risk-calc"
    >
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-300">
        {t('tradeForm.riskCalcTitle')}
      </h3>
      <p className="mt-1 text-[11px] text-ink-500">{t('tradeForm.riskCalcHint')}</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div>
          <label className={label}>{t('tradeForm.deposit')}</label>
          <input
            data-testid="risk-deposit"
            type="text"
            inputMode="decimal"
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            className={field}
            placeholder="10000"
          />
        </div>
        <div>
          <label className={label}>{t('tradeForm.riskMode')}</label>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setMode('percent')}
              className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium ${
                mode === 'percent' ? 'bg-accent/20 text-accent' : 'bg-ink-800 text-ink-400'
              }`}
            >
              %
            </button>
            <button
              type="button"
              onClick={() => setMode('fixed')}
              className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium ${
                mode === 'fixed' ? 'bg-accent/20 text-accent' : 'bg-ink-800 text-ink-400'
              }`}
            >
              $
            </button>
          </div>
        </div>
        {mode === 'percent' ? (
          <div>
            <label className={label}>{t('tradeForm.riskPercent')}</label>
            <input
              data-testid="risk-percent"
              type="text"
              inputMode="decimal"
              value={riskPercent}
              onChange={(e) => setRiskPercent(e.target.value)}
              className={field}
            />
          </div>
        ) : (
          <div>
            <label className={label}>{t('tradeForm.riskFixed')}</label>
            <input
              type="text"
              inputMode="decimal"
              value={riskFixed}
              onChange={(e) => setRiskFixed(e.target.value)}
              className={field}
            />
          </div>
        )}
        <div>
          <label className={label}>{t('tradeForm.stopLoss')}</label>
          <input
            data-testid="risk-stop"
            type="text"
            inputMode="decimal"
            value={localStop}
            onChange={(e) => setLocalStop(e.target.value)}
            className={field}
          />
        </div>
        <div className="col-span-2">
          <label className={label}>{t('tradeForm.takeProfit')}</label>
          <input
            type="text"
            inputMode="decimal"
            value={localTp}
            onChange={(e) => setLocalTp(e.target.value)}
            className={field}
            placeholder={t('tradeForm.optional')}
          />
        </div>
      </div>

      {errorKey ? (
        <p
          className="mt-2 text-xs font-medium text-amber-400"
          role="status"
          data-testid="risk-warning"
        >
          {t(errorKey)}
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-ink-300 sm:grid-cols-5">
        <div>
          <div className="text-ink-500">{t('tradeForm.calcRisk')}</div>
          <div className="font-semibold tabular-nums" data-testid="risk-amount">
            {result.ok ? formatMoney(result.riskAmount) : '—'}
          </div>
        </div>
        <div>
          <div className="text-ink-500">{t('tradeForm.calcSize')}</div>
          <div className="font-semibold tabular-nums" data-testid="risk-size">
            {result.ok ? formatSizeInput(result.positionSize) : '—'}
          </div>
        </div>
        <div>
          <div className="text-ink-500">{t('tradeForm.calcNotional')}</div>
          <div className="font-semibold tabular-nums">
            {result.ok ? formatMoney(result.notional) : '—'}
          </div>
        </div>
        <div>
          <div className="text-ink-500">{t('tradeForm.calcLeverage')}</div>
          <div className="font-semibold tabular-nums">
            {result.ok && result.leverage != null ? `${result.leverage.toFixed(2)}×` : '—'}
          </div>
        </div>
        <div>
          <div className="text-ink-500">{t('tradeForm.calcRr')}</div>
          <div className="font-semibold tabular-nums">
            {result.ok && result.rewardRiskRatio != null
              ? `1 : ${result.rewardRiskRatio.toFixed(2)}`
              : '—'}
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={!result.ok}
        onClick={() => {
          if (!result.ok) return;
          const stop = parseFlexibleNumber(localStop);
          const tpRaw = parseFlexibleNumber(localTp);
          onApply({
            stopLoss: stop,
            takeProfit: Number.isFinite(tpRaw) && tpRaw > 0 ? tpRaw : undefined,
            riskAmount: result.riskAmount,
            size: result.positionSize,
            leverage: result.leverage ?? undefined,
            margin: result.riskAmount,
          });
        }}
        className="mt-3 w-full rounded-lg border border-accent/40 bg-accent/15 py-2 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('tradeForm.applyRiskCalc')}
      </button>
    </section>
  );
}
