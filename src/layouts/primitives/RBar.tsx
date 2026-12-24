import { rBarWidthPct } from '@/layouts/compute/journalLayoutModel';

type Props = {
  r: number | null;
};

export default function RBar({ r }: Props) {
  if (r == null || !Number.isFinite(r)) {
    return <span className="text-ink-600">—</span>;
  }
  const width = rBarWidthPct(r);
  const positive = r >= 0;
  return (
    <div className="flex min-w-[4.5rem] items-center gap-1.5" data-testid="r-bar">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-800">
        <div
          className={`h-full rounded-full ${positive ? 'bg-success' : 'bg-danger'}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className={`text-[10px] ${positive ? 'text-success' : 'text-danger'}`}>
        {r >= 0 ? '+' : ''}
        {r.toFixed(2)}R
      </span>
    </div>
  );
}
