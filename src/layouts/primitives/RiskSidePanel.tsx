import { useState } from 'react';
import { Info } from 'lucide-react';
import { formatMoney } from '@/types';
import type { RiskPanelModel } from '@/layouts/compute/journalLayoutModel';
import {
  formatHmsCountdown,
  formatLiqDistancePct,
  formatSignedMoney,
  nextFundingSettlementUtc,
  riskBarFillPct,
} from '@/layouts/compute/journalLayoutModel';
import type { RiskLevel } from '@/layouts/types';
import LeverageGauge from '@/layouts/primitives/LeverageGauge';
import { useVisibleInterval } from '@/useVisibleInterval';

type Labels = {
  title: string;
  titleHint: string;
  atRisk: string;
  ofCapital: string;
  overallLeverage: string;
  weightedCaption: string;
  funding: string;
  fundingPer8h: string;
  nextFunding: string;
  distances: string;
  distancesHint: string;
  high: string;
  medium: string;
  low: string;
};

type Props = {
  model: RiskPanelModel;
  labels: Labels;
};

function levelBar(level: RiskLevel): string {
  if (level === 'critical' || level === 'high') return 'bg-danger';
  if (level === 'medium') return 'bg-warning';
  if (level === 'low') return 'bg-success';
  return 'bg-ink-600';
}

function levelDot(level: RiskLevel): string {
  if (level === 'critical' || level === 'high') return 'bg-danger';
  if (level === 'medium') return 'bg-warning';
  if (level === 'low') return 'bg-success';
  return 'bg-ink-500';
}

function Divider() {
  return <div className="mx-1 h-px bg-ink-600" data-testid="risk-panel-divider" />;
}

function Heading({
  children,
  hint,
}: {
  children: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <h2 className="text-sm font-semibold text-ink-100">{children}</h2>
      {hint ? (
        <span title={hint} className="text-ink-500">
          <Info size={13} aria-label={hint} />
        </span>
      ) : null}
    </div>
  );
}

function FundingCountdown({ prefix }: { prefix: string }) {
  const [now, setNow] = useState(() => Date.now());
  useVisibleInterval(() => setNow(Date.now()), 1000, true, { showDebounceMs: 0 });
  const remain = nextFundingSettlementUtc(new Date(now)).getTime() - now;
  return (
    <p className="mt-1 text-[11px] text-ink-500" data-testid="funding-next">
      {prefix.replace('{t}', formatHmsCountdown(remain))}
    </p>
  );
}

export default function RiskSidePanel({ model, labels }: Props) {
  return (
    <aside
      data-testid="risk-side-panel"
      className="rounded-xl border border-ink-800 bg-ink-900 px-4 py-4"
    >
      <Heading hint={labels.titleHint}>{labels.title}</Heading>

      <div className="mt-4 pb-4">
        <p className="text-xs text-ink-400">{labels.atRisk}</p>
        <p className="mt-1 text-[1.65rem] font-bold leading-none text-danger" data-testid="risk-at-risk">
          {formatMoney(model.totalAtRisk)}
        </p>
        {model.atRiskPctOfDeposit != null ? (
          <p className="mt-1.5 text-xs text-ink-500" data-testid="risk-at-risk-pct">
            {model.atRiskPctOfDeposit.toFixed(2)}% {labels.ofCapital}
          </p>
        ) : null}
      </div>

      <Divider />

      <div className="py-4">
        <LeverageGauge
          leverage={model.weightedLeverage}
          title={labels.overallLeverage}
          centerCaption={labels.weightedCaption}
        />
      </div>

      <Divider />

      <div className="py-4">
        <p className="text-xs text-ink-400">{labels.funding}</p>
        <p
          className={`mt-1 text-sm font-semibold ${
            model.fundingSum >= 0 ? 'text-success' : 'text-danger'
          }`}
          data-testid="funding-sum"
        >
          {formatSignedMoney(model.fundingSum)}
          <span className="font-medium text-ink-400"> {labels.fundingPer8h}</span>
        </p>
        <FundingCountdown prefix={labels.nextFunding} />
      </div>

      <Divider />

      <div className="pt-4">
        <div className="mb-3 flex items-center gap-1.5">
          <p className="text-xs font-medium text-ink-200">{labels.distances}</p>
          <span title={labels.distancesHint} className="text-ink-500">
            <Info size={12} aria-label={labels.distancesHint} />
          </span>
        </div>
        <ul className="space-y-2.5" data-testid="risk-liq-bars">
          {model.distances.map((d) => {
            const pct = d.pct;
            const width = pct == null ? 0 : Math.max(10, riskBarFillPct(pct, 40));
            return (
              <li key={d.id} className="flex items-center gap-2 text-xs">
                <span className={`h-2 w-2 shrink-0 rounded-full ${levelDot(d.level)}`} />
                <span className="w-[5.5rem] shrink-0 truncate font-medium text-ink-200">{d.label}</span>
                <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-ink-800">
                  <div className={`h-full ${levelBar(d.level)}`} style={{ width: `${width}%` }} />
                </div>
                <span
                  className={
                    d.level === 'critical' || d.level === 'high'
                      ? 'w-[4.2rem] shrink-0 text-right font-medium text-danger'
                      : d.level === 'medium'
                        ? 'w-[4.2rem] shrink-0 text-right font-medium text-warning'
                        : 'w-[4.2rem] shrink-0 text-right text-ink-300'
                  }
                >
                  {formatLiqDistancePct(pct, d.estimated)}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 space-y-1.5 text-[11px] text-ink-500">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-danger" /> {labels.high}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-warning" /> {labels.medium}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-success" /> {labels.low}
          </div>
        </div>
      </div>
    </aside>
  );
}
