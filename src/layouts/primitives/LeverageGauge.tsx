import { leverageGaugeRatio } from '@/layouts/compute/journalLayoutModel';

type Props = {
  leverage: number | null;
  title: string;
  centerCaption: string;
  cap?: number;
};

export default function LeverageGauge({ leverage, title, centerCaption, cap = 20 }: Props) {
  const ratio = leverageGaugeRatio(leverage, cap);
  const r = 72;
  const cx = 100;
  const cy = 92;
  const sw = 18;
  const start = Math.PI;
  const end = Math.PI - ratio * Math.PI;
  // SVG y grows downward — flip sin so the semicircle opens upward.
  const sx = cx + r * Math.cos(start);
  const sy = cy - r * Math.sin(start);
  const ex = cx + r * Math.cos(end);
  const ey = cy - r * Math.sin(end);
  const large = ratio > 0.5 ? 1 : 0;
  const track = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const arc =
    ratio > 0.001
      ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`
      : '';
  const text =
    leverage != null && Number.isFinite(leverage) ? `${leverage.toFixed(1)}x` : '—';

  return (
    <div data-testid="leverage-gauge" className="flex flex-col items-center">
      <p className="self-start text-xs text-ink-400">{title}</p>
      <svg viewBox="0 0 200 118" className="mt-1 h-[7.25rem] w-full max-w-[220px]" aria-hidden>
        <path
          d={track}
          fill="none"
          stroke="currentColor"
          className="text-ink-700"
          strokeWidth={sw}
          strokeLinecap="round"
        />
        {arc ? (
          <path
            d={arc}
            fill="none"
            stroke="currentColor"
            className="text-danger"
            strokeWidth={sw}
            strokeLinecap="round"
          />
        ) : null}
        <text
          x="100"
          y="74"
          textAnchor="middle"
          fill="currentColor"
          className="text-ink-50"
          fontSize="28"
          fontWeight="700"
        >
          {text}
        </text>
        <text
          x="100"
          y="94"
          textAnchor="middle"
          fill="currentColor"
          className="text-ink-500"
          fontSize="11"
        >
          {centerCaption}
        </text>
      </svg>
    </div>
  );
}
