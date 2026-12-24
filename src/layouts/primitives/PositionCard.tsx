import { Pencil, Trash2 } from 'lucide-react';
import { formatMoney, formatPrice, type Trade } from '@/types';
import type { LayoutOpenPosition } from '@/layouts/compute/journalLayoutModel';
import { formatSignedMoney } from '@/layouts/compute/journalLayoutModel';
import RiskBar from '@/layouts/primitives/RiskBar';
import AssetAvatar from '@/layouts/primitives/AssetAvatar';

type Props = {
  position: LayoutOpenPosition;
  longLabel: string;
  shortLabel: string;
  entryLabel: string;
  currentLabel: string;
  liqLabel: string;
  sizeLabel: string;
  marginLabel: string;
  onEdit?: (trade: Trade) => void;
  onDelete?: (id: string) => void;
};

export default function PositionCard({
  position: p,
  longLabel,
  shortLabel,
  entryLabel,
  currentLabel,
  liqLabel,
  sizeLabel,
  marginLabel,
  onEdit,
  onDelete,
}: Props) {
  const isLong = p.side === 'long';
  const upnlTone = p.unrealizedPnl >= 0 ? 'text-success' : 'text-danger';
  const ring = isLong ? 'border-success/35 bg-success/[0.06]' : 'border-danger/35 bg-danger/[0.06]';
  const trade = p.trade;
  const sizeText =
    p.size > 0 ? `${p.size} ${p.asset}` : '—';

  return (
    <article
      data-testid={trade ? `trade-row-${trade.asset}` : `position-card-${p.asset}`}
      className={`rounded-xl border p-3.5 sm:p-4 ${ring}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <AssetAvatar asset={p.asset} size={32} />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink-100">{p.asset}</h3>
            <p className={`text-[11px] font-semibold ${isLong ? 'text-success' : 'text-danger'}`}>
              {isLong ? longLabel : shortLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {p.leverage != null && p.leverage > 0 ? (
            <span className="rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold text-ink-200">
              {p.leverage.toFixed(p.leverage % 1 === 0 ? 0 : 1)}x
            </span>
          ) : null}
          {trade && onEdit && onDelete ? (
            <>
              <button
                type="button"
                data-testid={`trade-edit-${trade.asset}`}
                onClick={() => onEdit(trade)}
                className="rounded-lg p-1 text-ink-500 hover:bg-ink-800 hover:text-ink-200"
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                data-testid={`trade-delete-${trade.asset}`}
                onClick={() => onDelete(trade.id)}
                className="rounded-lg p-1 text-ink-500 hover:bg-ink-800 hover:text-danger"
              >
                <Trash2 size={13} />
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <p className="text-ink-500">{entryLabel}</p>
          <p className="font-medium text-ink-100">{formatPrice(p.entryPrice)}</p>
        </div>
        <div className="text-right">
          <p className="text-ink-500">{currentLabel}</p>
          <p className="font-medium text-ink-100">
            {p.currentPrice != null ? formatPrice(p.currentPrice) : '—'}
          </p>
        </div>
      </div>

      <div className={`mt-3 text-sm font-semibold ${upnlTone}`}>
        uPnL {formatSignedMoney(p.unrealizedPnl)}
        {p.upnlPct !== 0 ? (
          <span className="ml-2 text-xs font-medium">
            {p.upnlPct >= 0 ? '+' : ''}
            {p.upnlPct.toFixed(2)}%
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        <p className="mb-1 text-[11px] text-ink-500">
          {liqLabel}
          {p.liquidationPrice != null ? ` · ${formatPrice(p.liquidationPrice)}` : ''}
        </p>
        {p.liqDistancePct != null ? <RiskBar remainingPct={p.liqDistancePct} /> : null}
      </div>

      <div className="mt-3 flex justify-between text-[11px] text-ink-500">
        <span>
          {sizeLabel}: {sizeText}
        </span>
        <span>
          {marginLabel}: {p.margin != null ? formatMoney(p.margin) : '—'}
        </span>
      </div>
    </article>
  );
}
