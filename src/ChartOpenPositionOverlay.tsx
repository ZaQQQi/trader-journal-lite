import { memo } from 'react';
import { usePreferences } from '@/PreferencesContext';
import { formatMoney, formatPct, formatPrice } from '@/types';
import type { ChartPositionSnapshot } from '@/chartOpenPosition';

function formatSize(n: number): string {
  if (n >= 100) return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 6 });
}

const ChartOpenPositionOverlay = memo(function ChartOpenPositionOverlay({
  positions,
}: {
  positions: ChartPositionSnapshot[];
}) {
  const { t } = usePreferences();
  if (positions.length === 0) return null;

  const shown = positions.slice(0, 2);
  const extra = positions.length - shown.length;

  return (
    <div className="shrink-0 border-b border-ink-800 bg-ink-950/90 px-2 py-1">
      {shown.map((pos) => {
        const pnlPositive = pos.pnl >= 0;
        const showPnl = pos.live || pos.pnl !== 0;
        return (
          <p key={pos.id} className="truncate font-mono text-[10px] leading-snug text-ink-200">
            <span className={pos.side === 'short' ? 'font-semibold text-danger' : 'font-semibold text-success'}>
              {pos.side === 'short' ? t('multiCharts.posShort') : t('multiCharts.posLong')}
            </span>
            {pos.size > 0 ? (
              <>
                <span className="text-ink-600"> · </span>
                <span>
                  {formatSize(pos.size)} {pos.asset}
                </span>
              </>
            ) : null}
            <span className="text-ink-600"> · </span>
            <span>{t('multiCharts.posEntry', { price: formatPrice(pos.entryPrice) })}</span>
            {showPnl ? (
              <>
                <span className="text-ink-600"> · </span>
                <span className={pnlPositive ? 'text-success' : 'text-danger'}>
                  {t('multiCharts.posPnl', {
                    value: `${pnlPositive ? '+' : ''}${formatMoney(pos.pnl)}`,
                    pct: formatPct(pos.pnlPct),
                  })}
                </span>
              </>
            ) : null}
            {pos.leverage != null && pos.leverage > 0 ? (
              <>
                <span className="text-ink-600"> · </span>
                <span>{t('multiCharts.posLev', { n: String(pos.leverage) })}</span>
              </>
            ) : null}
            {pos.liquidationPrice != null && pos.liquidationPrice > 0 ? (
              <>
                <span className="text-ink-600"> · </span>
                <span className="text-danger/90">
                  {t('multiCharts.posLiq', { price: formatPrice(pos.liquidationPrice) })}
                </span>
              </>
            ) : null}
          </p>
        );
      })}
      {extra > 0 ? (
        <p className="text-[10px] text-ink-500">{t('multiCharts.posMore', { n: extra })}</p>
      ) : null}
    </div>
  );
});

export default ChartOpenPositionOverlay;
