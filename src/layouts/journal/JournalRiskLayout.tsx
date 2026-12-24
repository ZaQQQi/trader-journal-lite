import { ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { formatPrice, formatMoney } from '@/types';
import { usePreferences } from '@/PreferencesContext';
import { useJournalLayoutModel } from '@/layouts/useJournalLayoutModel';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';
import JournalFilterBar from '@/layouts/journal/JournalFilterBar';
import RiskSidePanel from '@/layouts/primitives/RiskSidePanel';
import RiskBadge from '@/layouts/primitives/RiskBadge';
import AssetAvatar from '@/layouts/primitives/AssetAvatar';
import { formatSignedMoney } from '@/layouts/compute/journalLayoutModel';

export default function JournalRiskLayout(props: JournalLayoutProps) {
  const { t } = usePreferences();
  const model = useJournalLayoutModel(props);
  const sorted = [...model.openPositions].sort(
    (a, b) => (a.liqDistancePct ?? 999) - (b.liqDistancePct ?? 999),
  );
  const notionalSum = sorted.reduce((s, p) => s + (p.positionValue ?? p.margin ?? 0), 0);

  return (
    <div className="journal-view" data-testid="journal-layout" data-layout="risk">
      <JournalFilterBar
        trades={props.trades}
        statusFilter={props.statusFilter}
        onStatusFilterChange={props.onStatusFilterChange}
      />
      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
          <div className="flex items-center justify-between border-b border-ink-800 px-3 py-2.5">
            <h2 className="text-sm font-semibold text-ink-100">{t('layouts.openPositions')}</h2>
            <span className="text-xs text-ink-500">{t('layouts.sortByLiq')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-ink-500">
                  <th className="px-3 py-2">{t('tradeTable.asset')}</th>
                  <th className="px-3 py-2">{t('positions.side')}</th>
                  <th className="px-3 py-2">{t('positions.size')}</th>
                  <th className="px-3 py-2">{t('positions.entry')}</th>
                  <th
                    className="border-l border-ink-700 bg-ink-850/80 px-3 py-2 text-right"
                    data-testid="risk-liq-col-header"
                  >
                    <span className="inline-flex items-center justify-end gap-1">
                      {t('layouts.toLiqPct')}
                      <span className="text-sm font-bold text-danger" aria-hidden>
                        ↓
                      </span>
                    </span>
                  </th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => {
                  const high = p.riskLevel === 'critical' || p.riskLevel === 'high';
                  const med = p.riskLevel === 'medium';
                  const band = high
                    ? 'border-l border-ink-700 bg-danger/[0.10]'
                    : med
                      ? 'border-l border-ink-700 bg-warning/[0.08]'
                      : 'border-l border-ink-700 bg-ink-850/80';
                  return (
                    <tr
                      key={p.id}
                      data-testid={p.trade ? `trade-row-${p.trade.asset}` : `position-card-${p.asset}`}
                      className="border-t border-ink-850 hover:bg-ink-850"
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <AssetAvatar asset={p.asset} />
                          <div>
                            <div className="font-medium text-ink-100">{p.asset}</div>
                            <div className="text-[10px] text-ink-500">{p.venue || '—'}</div>
                            {p.positionValue != null ? (
                              <div className="text-[10px] text-ink-600">
                                {formatMoney(p.positionValue)}
                              </div>
                            ) : p.margin != null ? (
                              <div className="text-[10px] text-ink-600">{formatMoney(p.margin)}</div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            p.side === 'long'
                              ? 'bg-success/15 text-success'
                              : 'bg-danger/15 text-danger'
                          }`}
                        >
                          {p.side === 'long' ? t('tradeTable.long') : t('tradeTable.short')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-ink-200">
                        <div>
                          {p.size} {p.asset}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-ink-200">{formatPrice(p.entryPrice)}</td>
                      <td className={`px-3 py-2.5 text-right ${band}`}>
                        <RiskBadge
                          level={p.riskLevel}
                          pct={p.liqDistancePct}
                          estimated={p.liqEstimated}
                          highLabel={t('layouts.riskHighShort')}
                          mediumLabel={t('layouts.riskMediumShort')}
                          lowLabel={t('layouts.riskLowShort')}
                        />
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          {p.trade ? (
                            <>
                              <button
                                type="button"
                                data-testid={`trade-edit-${p.trade.asset}`}
                                onClick={() => props.onEdit(p.trade!)}
                                className="rounded p-1 text-ink-500 hover:text-ink-200"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                data-testid={`trade-delete-${p.trade.asset}`}
                                onClick={() => props.onDelete(p.trade!.id)}
                                className="rounded p-1 text-ink-500 hover:text-danger"
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          ) : null}
                          <ChevronRight size={16} className="text-ink-600" aria-hidden />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sorted.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-500">{t('positions.none')}</p>
          ) : (
            <div className="flex justify-between border-t border-ink-800 px-3 py-2 text-xs text-ink-500">
              <span>
                {t('layouts.positionsCount', { n: sorted.length })}
                {notionalSum > 0 ? ` · ${formatMoney(notionalSum)}` : ''}
              </span>
            </div>
          )}
        </div>
        <div className="w-full shrink-0 lg:w-80">
          <RiskSidePanel
            model={model.riskPanel}
            labels={{
              title: t('layouts.myRisk'),
              titleHint: t('layouts.myRiskHint'),
              atRisk: t('layouts.totalAtRisk'),
              ofCapital: t('layouts.ofCapital'),
              overallLeverage: t('layouts.overallLeverage'),
              weightedCaption: t('layouts.weightedCaption'),
              funding: t('layouts.fundingSum'),
              fundingPer8h: t('layouts.fundingPer8h'),
              nextFunding: t('layouts.nextFunding'),
              distances: t('layouts.liqDistances'),
              distancesHint: t('layouts.liqDistancesHint'),
              high: t('layouts.riskHigh'),
              medium: t('layouts.riskMedium'),
              low: t('layouts.riskLow'),
            }}
          />
        </div>
      </div>
      <p className="sr-only">{formatSignedMoney(model.upnl)}</p>
    </div>
  );
}
