type Props = {
  values: number[];
  positive?: boolean;
  className?: string;
  width?: number;
  height?: number;
};

export default function Sparkline({
  values,
  positive = true,
  className,
  width = 88,
  height = 28,
}: Props) {
  if (values.length < 2) return null;
  const minY = Math.min(...values);
  const maxY = Math.max(...values);
  const spanY = Math.max(maxY - minY, 1e-9);
  const d = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - minY) / spanY) * (height - 4) - 2;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className ?? 'h-7 w-20 shrink-0'}
      aria-hidden
      data-testid="layout-sparkline"
    >
      <path
        d={d}
        fill="none"
        className={positive ? 'stroke-success' : 'stroke-danger'}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
