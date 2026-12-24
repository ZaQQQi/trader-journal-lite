import type { Trade } from '@/types';
import { miniChartValues } from '@/layouts/compute/journalLayoutModel';
import TradeAttachmentThumbs from '@/TradeAttachmentThumbs';

type Props = {
  trade: Trade;
  className?: string;
};

export default function MiniChartThumb({ trade, className }: Props) {
  const values = miniChartValues(trade);
  const hasAtt = (trade.attachments?.length ?? 0) > 0;
  const minY = values.length ? Math.min(...values) : 0;
  const maxY = values.length ? Math.max(...values) : 1;
  const spanY = Math.max(maxY - minY, 1e-9);
  const w = 132;
  const h = 64;
  const up = trade.side === 'long';
  const d = values
    .map((v, i) => {
      const x = values.length === 1 ? 0 : (i / (values.length - 1)) * w;
      const y = h - ((v - minY) / spanY) * (h - 8) - 4;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      data-testid="mini-chart-thumb"
      className={`relative overflow-hidden rounded-md border border-ink-800 bg-ink-950 ${className ?? ''}`}
      style={{ width: w, height: h }}
    >
      {values.length >= 2 ? (
        <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full" aria-hidden>
          <path
            d={d}
            fill="none"
            className={up ? 'stroke-success' : 'stroke-danger'}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <div className="flex h-full items-center justify-center text-[10px] text-ink-600">
          {trade.asset}
        </div>
      )}
      {hasAtt ? (
        <div className="absolute bottom-0.5 right-0.5 scale-75 origin-bottom-right">
          <TradeAttachmentThumbs attachments={trade.attachments} className="mt-0" />
        </div>
      ) : null}
    </div>
  );
}
