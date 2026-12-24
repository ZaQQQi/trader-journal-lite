export type MarketSection = 'favorites' | 'crypto' | 'stocks' | 'etf' | 'indices';

export type CryptoMarketRow = {
  symbol: string;
  name: string;
  rank: number;
  price: number;
  changePct24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  image?: string;
};

export type StockMarketRow = {
  symbol: string;
  name: string;
  price: number;
  changePct: number | null;
  marketCap: number | null;
  volume: number | null;
  peRatio: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  kind?: 'equity' | 'index' | 'etf';
};

export function formatCompactUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}M`;
  }
  return `${sign}$${abs.toLocaleString('ru-RU', { maximumFractionDigits: 0 })}`;
}

export function formatCompactCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${(abs / 1_000_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}B`;
  }
  if (abs >= 1_000_000) {
    return `${(abs / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}M`;
  }
  if (abs >= 1_000) {
    return `${(abs / 1_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}K`;
  }
  return abs.toLocaleString('ru-RU', { maximumFractionDigits: 0 });
}
