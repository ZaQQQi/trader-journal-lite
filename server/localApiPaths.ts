import path from 'node:path';
import { getProjectDataDir } from './appDataPaths.ts';

const DATA_DIR = getProjectDataDir();

export type JsonStoreShape = 'array' | 'object';

export type JsonStoreRoute = {
  apiPath: string;
  dataFile: string;
  /** Top-level JSON type expected on POST. */
  shape: JsonStoreShape;
  /** GET-only store (e.g. one-time import seed); POST rejected with 405. */
  readOnly?: boolean;
};

export const JSON_STORE_ROUTES: readonly JsonStoreRoute[] = [
  { apiPath: '/api/journal', dataFile: path.join(DATA_DIR, 'trades.json'), shape: 'array' },
  { apiPath: '/api/holdings', dataFile: path.join(DATA_DIR, 'holdings.json'), shape: 'array' },
  {
    apiPath: '/api/spot-purchases',
    dataFile: path.join(DATA_DIR, 'spot-purchases.json'),
    shape: 'array',
  },
  {
    apiPath: '/api/journal-charts',
    dataFile: path.join(DATA_DIR, 'journal-charts.json'),
    shape: 'object',
  },
  {
    apiPath: '/api/whitebird-entries',
    dataFile: path.join(DATA_DIR, 'whitebird-entries.json'),
    shape: 'array',
  },
  {
    apiPath: '/api/whitebird-seed',
    dataFile: path.join(DATA_DIR, 'whitebird-seed.json'),
    shape: 'array',
    readOnly: true,
  },
  { apiPath: '/api/notepad', dataFile: path.join(DATA_DIR, 'notepad.json'), shape: 'object' },
  {
    apiPath: '/api/preferences',
    dataFile: path.join(DATA_DIR, 'preferences.json'),
    shape: 'object',
  },
  {
    apiPath: '/api/telegram-bots',
    dataFile: path.join(DATA_DIR, 'telegram-bots.json'),
    shape: 'array',
  },
  {
    apiPath: '/api/price-alerts',
    dataFile: path.join(DATA_DIR, 'price-alerts.json'),
    shape: 'array',
  },
  {
    apiPath: '/api/journal-telegram-digest',
    dataFile: path.join(DATA_DIR, 'journal-telegram-digest.json'),
    shape: 'object',
  },
  {
    apiPath: '/api/journal-telegram-trades-export',
    dataFile: path.join(DATA_DIR, 'journal-telegram-trades-export.json'),
    shape: 'object',
  },
  {
    apiPath: '/api/whale-telegram',
    dataFile: path.join(DATA_DIR, 'whale-telegram.json'),
    shape: 'object',
  },
  {
    apiPath: '/api/portfolio-risk',
    dataFile: path.join(DATA_DIR, 'portfolio-risk.json'),
    shape: 'object',
  },
] as const;

export function apiPathMatches(url: string | undefined, apiPath: string): boolean {
  const pathOnly = url?.split('?')[0] ?? '';
  return pathOnly === apiPath;
}

export function requestPathname(url: string | undefined): string {
  return url?.split('?')[0] ?? '';
}
