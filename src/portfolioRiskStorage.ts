import {
  parsePortfolioRiskConfig,
  preparePortfolioRiskConfigBeforeSave,
  preparePortfolioRiskConfigForApiSync,
  type PortfolioRiskConfig,
} from '@/portfolioRisk/portfolioRiskTypes';
import { createJsonStore } from '@/createJsonStore';

export const PORTFOLIO_RISK_STORAGE_KEY = 'trade-journal:portfolio-risk:v1';
const API_PATH = '/api/portfolio-risk';

const store = createJsonStore<PortfolioRiskConfig>({
  storageKey: PORTFOLIO_RISK_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parsePortfolioRiskConfig,
  defaultValue: preparePortfolioRiskConfigBeforeSave(parsePortfolioRiskConfig('{}')),
  prepareBeforeSave: preparePortfolioRiskConfigForApiSync,
  prepareLocalStorage: preparePortfolioRiskConfigForApiSync,
  fileSyncInProtectedMode: true,
});

export function loadPortfolioRiskConfig(): Promise<PortfolioRiskConfig> {
  return store.loadItems();
}

export function loadPortfolioRiskConfigLocal(): PortfolioRiskConfig {
  return store.loadItemsLocal();
}

export async function savePortfolioRiskConfig(config: PortfolioRiskConfig): Promise<void> {
  await store.saveItems(config);
}

export function flushPortfolioRiskConfig(config: PortfolioRiskConfig): void {
  store.flushItems(config);
}