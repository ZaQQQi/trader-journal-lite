import { useMemo, useState } from 'react';
import type { HlHistoryPoint } from '@/hyperliquidApi';
import { formatMoney } from '@/types';

type Props = {
  points: HlHistoryPoint[];
  className?: string;
  strokeClassName?: string;
  fillClassName?: string;
  positive?: boolean;
  compact?: boolean;
};

/** Lightweight SVG equity / PnL chart (no chart lib). */
export default function WhaleEquityChart({
  points,
  className = '',
  strokeClassName = 'stroke-success',
  fillClassName = 'fill-success/25',
  positive = true,
  compact = false,
}: Props) {
  const w = 640;
  const h = compact ? 160 : 220;
  const padX = 8;
  const padY = compact ? 12 : 16;
  const shellH = compact ? 'h-36' : 'h-52';
  const [hover, setHover] = useState<{ x: number; y: number; v: number; t: number } | null>(null);

  const layout = useMemo(() => {
    if (points.length < 2) return null;
    const xs = points.map((p) => p.t);
    const ys = points.map((p) => p.v);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);
    const y0 = minY - spanY * 0.08;
    const y1 = maxY + spanY * 0.08;
    const ySpan = Math.max(y1 - y0, 1);
    const coords = points.map((p) => {
      const x = padX + ((p.t - minX) / spanX) * (w - padX * 2);
      const y = padY + (1 - (p.v - y0) / ySpan) * (h - padY * 2);
      return { x, y, v: p.v, t: p.t };
    });
    const line = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${coords[coords.length - 1]!.x.toFixed(1)},${(h - padY).toFixed(1)} L${coords[0]!.x.toFixed(1)},${(h - padY).toFixed(1)} Z`;
    return { coords, line, area, last: coords[coords.length - 1]! };
  }, [h, padX, padY, points, w]);

  if (!layout) {
    return (
      <div className={`flex ${shellH} items-center justify-center text-sm text-ink-500 ${className}`}>
        —
      </div>
    );
  }

  const { coords, line, area, last } = layout;
  const stroke = positive ? strokeClassName : 'stroke-danger';
  const fill = positive ? fillClassName : 'fill-danger/20';

  const pickNearest = (clientX: number, rect: DOMRect) => {
    const xSvg = ((clientX - rect.left) / rect.width) * w;
    let best = coords[0]!;
    let bestDist = Math.abs(best.x - xSvg);
    for (const c of coords) {
      const d = Math.abs(c.x - xSvg);
      if (d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
    setHover(best);
  };

  return (
    <div className={`relative ${shellH} w-full ${className}`}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-full w-full"
        role="img"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          pickNearest(event.clientX, rect);
        }}
      >
        <path d={area} className={fill} />
        <path d={line} fill="none" className={stroke} strokeWidth={2.5} strokeLinejoin="round" />
        <circle
          cx={hover?.x ?? last.x}
          cy={hover?.y ?? last.y}
          r={4.5}
          className={positive ? 'fill-success' : 'fill-danger'}
        />
      </svg>
      {hover ? (
        <div
          className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded border border-ink-800 bg-ink-900 px-2 py-1 text-[10px] tabular-nums shadow-md"
          style={{ maxWidth: '90%' }}
        >
          <span className={hover.v >= 0 ? 'text-success' : 'text-danger'}>
            {formatMoney(hover.v)}
          </span>
          <span className="ml-2 text-ink-500">
            {new Date(hover.t).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Tiny sparkline for PNL row. */
export function WhaleSparkline({
  points,
  positive,
}: {
  points: HlHistoryPoint[];
  positive: boolean;
}) {
  const w = 72;
  const h = 28;
  if (points.length < 2) return null;
  const ys = points.map((p) => p.v);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanY = Math.max(maxY - minY, 1e-9);
  const d = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((p.v - minY) / spanY) * (h - 4) - 2;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-16 shrink-0" aria-hidden>
      <path
        d={d}
        fill="none"
        className={positive ? 'stroke-success' : 'stroke-danger'}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </svg>
  );
}