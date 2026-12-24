import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import {
  parsePortfolioRiskTelemetry,
  type PortfolioRiskTelemetry,
} from '../src/portfolioRisk/portfolioRiskTypes.ts';

const TELEMETRY_FILE = path.join(getProjectDataDir(), 'portfolio-risk-telemetry.json');
const MAX_AGE_MS = 20 * 60_000;

export function readPortfolioRiskTelemetry(): PortfolioRiskTelemetry | null {
  try {
    if (!fs.existsSync(TELEMETRY_FILE)) return null;
    const raw = fs.readFileSync(TELEMETRY_FILE, 'utf8');
    return parsePortfolioRiskTelemetry(raw);
  } catch {
    return null;
  }
}

export function writePortfolioRiskTelemetry(payload: PortfolioRiskTelemetry): void {
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  writeFileAtomic(TELEMETRY_FILE, `${JSON.stringify(payload, null, 2)}\n`);
}

export function readFreshPortfolioRiskTelemetry(now = new Date()): PortfolioRiskTelemetry | null {
  const snap = readPortfolioRiskTelemetry();
  if (!snap) return null;
  const age = now.getTime() - Date.parse(snap.updatedAt);
  if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) return null;
  return snap;
}