import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';
import { buildPortfolioRiskAggregate } from '@/portfolioRisk/portfolioRiskAggregate';
import { evaluatePortfolioRisk } from '@/portfolioRisk/portfolioRiskEvaluate';
import type { PortfolioRiskConfig, PortfolioRiskStatusLevel } from '@/portfolioRisk/portfolioRiskTypes';
import {
  loadPortfolioRiskConfig,
  savePortfolioRiskConfig,
} from '@/portfolioRiskStorage';
import { ensureTelegramBotsFileSynced, loadTelegramBots } from '@/telegramBotStorage';
import type { TelegramBotConfig } from '@/priceAlertTypes';
import { usePreferences } from '@/PreferencesContext';
import type { Trade } from '@/types';
import type { JournalLiveData } from '@/useJournalLivePositions';
import { formatMoney } from '@/types';

type Props = {
  live: JournalLiveData;
  trades: readonly Trade[];
  compact?: boolean;
};

const STATUS_CLASS: Record<PortfolioRiskStatusLevel, string> = {
  ok: 'border-success/40 bg-success/5 text-success',
  warning: 'border-warning/40 bg-warning/5 text-warning',
  violation: 'border-danger/40 bg-danger/5 text-danger',
};

export default memo(function PortfolioRiskPanel({ live, trades, compact = false }: Props) {
  const { t } = usePreferences();
  const timeZone = GOALS_LIMITS_TZ;
  const [config, setConfig] = useState<PortfolioRiskConfig | null>(null);
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      await ensureTelegramBotsFileSynced();
      const [cfg, b] = await Promise.all([loadPortfolioRiskConfig(), loadTelegramBots()]);
      setConfig(cfg);
      setBots(b);
    })();
  }, []);

  const evaluation = useMemo(() => {
    if (!config || !live.hasSource) return null;
    const aggregate = buildPortfolioRiskAggregate({
      hlPositions: live.hlPositions,
      asterPositions: live.asterPositions,
      hlBalances: live.hlBalances,
      asterBalances: live.asterBalances,
      trades,
      timeZone,
    });
    return evaluatePortfolioRisk(aggregate, config);
  }, [config, live, trades, timeZone]);

  const patch = useCallback((partial: Partial<PortfolioRiskConfig>) => {
    setConfig((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  const persist = useCallback(async () => {
    if (!config) return;
    setSaving(true);
    try {
      await savePortfolioRiskConfig(config);
    } finally {
      setSaving(false);
    }
  }, [config]);

  if (!live.hasSource) {
    return (
      <p className="text-sm text-ink-500">{t('portfolioRisk.noWallets')}</p>
    );
  }

  const status = evaluation?.status ?? 'ok';
  const agg = evaluation?.aggregate;

  return (
    <section
      className="rounded-xl border border-ink-800 bg-ink-900/60 p-4"
      data-testid="portfolio-risk-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert size={18} className="text-accent" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('portfolioRisk.title')}</h2>
            {!compact && (
              <p className="text-xs text-ink-500">{t('portfolioRisk.subtitle')}</p>
            )}
          </div>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${STATUS_CLASS[status]}`}
          data-testid="portfolio-risk-status"
        >
          {t(`portfolioRisk.status.${status}`)}
        </span>
      </div>

      {agg && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-ink-500">{t('portfolioRisk.metric.leverage')}</dt>
            <dd className="font-medium tabular-nums text-ink-100">
              {agg.effectiveLeverage != null ? `${agg.effectiveLeverage.toFixed(2)}x` : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-500">{t('portfolioRisk.metric.exposure')}</dt>
            <dd className="font-medium tabular-nums text-ink-100">{formatMoney(agg.totalNotionalUsd)}</dd>
          </div>
          <div>
            <dt className="text-ink-500">{t('portfolioRisk.metric.minLiq')}</dt>
            <dd className="font-medium tabular-nums text-ink-100">
              {agg.minLiquidationDistancePct != null
                ? `${agg.minLiquidationDistancePct.toFixed(1)}%`
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-500">{t('portfolioRisk.metric.upnl')}</dt>
            <dd className={`font-medium tabular-nums ${agg.totalUnrealizedPnlUsd >= 0 ? 'text-success' : 'text-danger'}`}>
              {formatMoney(agg.totalUnrealizedPnlUsd)}
            </dd>
          </div>
          <div>
            <dt className="text-ink-500">{t('portfolioRisk.metric.dailyPnl')}</dt>
            <dd className={`font-medium tabular-nums ${agg.dailyPnlUsd >= 0 ? 'text-success' : 'text-danger'}`}>
              {formatMoney(agg.dailyPnlUsd)}
            </dd>
          </div>
          {agg.coinConcentration[0] && (
            <div>
              <dt className="text-ink-500">{t('portfolioRisk.metric.topCoin')}</dt>
              <dd className="font-medium tabular-nums text-ink-100">
                {agg.coinConcentration[0].asset} {agg.coinConcentration[0].pct.toFixed(0)}%
              </dd>
            </div>
          )}
        </dl>
      )}

      {evaluation && evaluation.violations.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-ink-300">
          {evaluation.violations.slice(0, compact ? 3 : 8).map((v, i) => (
            <li key={`${v.kind}-${v.asset ?? ''}-${i}`} className={v.level === 'violation' ? 'text-danger' : 'text-warning'}>
              {v.kind === 'concentration' && v.asset
                ? t(v.messageKey, { asset: v.asset, pct: String(v.detail.pct), max: String(v.detail.max) })
                : v.kind === 'leverage'
                  ? t(v.messageKey, { leverage: String(v.detail.leverage), max: String(v.detail.max) })
                  : v.kind === 'liquidationDistance'
                    ? t(v.messageKey, { distance: String(v.detail.distance), min: String(v.detail.min) })
                    : t(v.messageKey, { pnl: String(v.detail.pnl), limit: String(v.detail.limit) })}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className="fluent-focus mt-3 text-xs font-medium text-accent hover:underline"
        onClick={() => setSettingsOpen((open) => !open)}
      >
        {settingsOpen ? t('portfolioRisk.hideSettings') : t('portfolioRisk.showSettings')}
      </button>

      {settingsOpen && config && (
        <form
          className="mt-3 space-y-3 border-t border-ink-800 pt-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void persist();
          }}
        >
          <label className="flex items-center gap-2 text-ink-200">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
            />
            {t('portfolioRisk.telegramEnabled')}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field
              label={t('portfolioRisk.maxLeverage')}
              value={config.maxTotalLeverage ?? ''}
              onChange={(v) => patch({ maxTotalLeverage: v === '' ? null : Number(v) })}
            />
            <Field
              label={t('portfolioRisk.maxConcentration')}
              value={config.maxCoinConcentrationPct ?? ''}
              onChange={(v) => patch({ maxCoinConcentrationPct: v === '' ? null : Number(v) })}
            />
            <Field
              label={t('portfolioRisk.minLiqDistance')}
              value={config.minLiquidationDistancePct ?? ''}
              onChange={(v) => patch({ minLiquidationDistancePct: v === '' ? null : Number(v) })}
            />
            <Field
              label={t('portfolioRisk.cooldownMin')}
              value={config.cooldownMinutes}
              onChange={(v) => patch({ cooldownMinutes: Number(v) || 0 })}
            />
            <Field
              label={t('portfolioRisk.drawdownLimit')}
              value={config.dailyDrawdownValue ?? ''}
              onChange={(v) => patch({ dailyDrawdownValue: v === '' ? null : Number(v) })}
            />
            <label className="block text-xs text-ink-400">
              {t('portfolioRisk.drawdownMode')}
              <select
                className="fluent-focus mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-ink-100"
                value={config.dailyDrawdownMode}
                onChange={(e) =>
                  patch({
                    dailyDrawdownMode: e.target.value === 'percent' ? 'percent' : 'usd',
                  })
                }
              >
                <option value="usd">USD</option>
                <option value="percent">%</option>
              </select>
            </label>
          </div>
          <label className="block text-xs text-ink-400">
            {t('portfolioRisk.telegramBot')}
            <select
              className="fluent-focus mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-ink-100"
              value={config.botId}
              onChange={(e) => patch({ botId: e.target.value })}
            >
              <option value="">{t('portfolioRisk.telegramBotNone')}</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>{b.name || b.id}</option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink-950 disabled:opacity-50"
          >
            {saving ? '…' : t('wallets.save')}
          </button>
        </form>
      )}
    </section>
  );
});

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-xs text-ink-400">
      {label}
      <input
        type="number"
        min={0}
        step="any"
        className="fluent-focus mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 tabular-nums text-ink-100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}