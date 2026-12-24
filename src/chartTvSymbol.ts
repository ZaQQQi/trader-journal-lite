import {
  DISPLAY_SYMBOL,
  SYMBOL_LABELS,
  TOP_EQUITY_SYMBOLS,
  TOP_ETF_SYMBOLS,
  toDisplaySymbol,
} from '../server/topStockSymbols.ts';

const TV_COMMODITY: Record<string, string> = {
  WTIOIL: 'TVC:USOIL',
  CL: 'TVC:USOIL',
  BRENTOIL: 'TVC:UKOIL',
  GOLD: 'TVC:GOLD',
  XAU: 'TVC:GOLD',
  SILVER: 'TVC:SILVER',
  XAG: 'TVC:SILVER',
  COPPER: 'OANDA:XCUUSD',
  PLATINUM: 'TVC:PLATINUM',
  NATGAS: 'TVC:NATURALGAS',
  URANIUM: 'AMEX:URA',
  ALUMINIUM: 'TVC:ALUMINUM',
};

const INDEX_TV: Record<string, string> = {
  '^GSPC': 'SP:SPX',
  '^DJI': 'TVC:DJI',
  '^IXIC': 'NASDAQ:NDX',
  '^RUT': 'TVC:RUT',
  '^VIX': 'CBOE:VIX',
  '^FTSE': 'FTSE:UKX',
  '^GDAXI': 'XETR:DAX',
  '^FCHI': 'EURONEXT:PX1',
  '^N225': 'TVC:NI225',
  '^HSI': 'HKEX:HSI',
  '^STOXX50E': 'TVC:SX5E',
  '^AXJO': 'ASX:XJO',
  '^KS11': 'KRX:KOSPI',
  '^TWII': 'TWSE:TI01',
  '^BVSP': 'BMFBOVESPA:IBOV',
  '^MXX': 'BMV:ME',
  '^NSEI': 'NSE:NIFTY',
  '^BSESN': 'BSE:SENSEX',
};

const NYSE_SYMBOLS = new Set([
  'JPM',
  'V',
  'XOM',
  'JNJ',
  'WMT',
  'PG',
  'CVX',
  'MRK',
  'KO',
  'BAC',
  'UNP',
  'RTX',
  'T',
  'LOW',
  'UPS',
  'MS',
  'BA',
  'GS',
  'BLK',
  'DE',
  'SCHW',
  'AXP',
  'MDT',
  'TJX',
  'LMT',
  'CI',
  'CB',
  'MDLZ',
  'SYK',
  'CVS',
  'MO',
  'SO',
  'CL',
  'USB',
  'PNC',
  'DUK',
  'EQIX',
  'ITW',
  'APD',
  'WM',
  'BRK-B',
  'BRK.B',
  'UNH',
  'HD',
  'DIS',
  'NEE',
  'PFE',
  'CAT',
  'HON',
  'TMO',
  'ABT',
  'DHR',
  'PM',
  'TXN',
  'GE',
  'VZ',
  'IBM',
  'CMCSA',
  'SPGI',
  'ADI',
  'REGN',
  'GILD',
  'BKNG',
  'VRTX',
  'TMUS',
  'PLD',
  'ELV',
  'AMGN',
  'COST',
  'PEP',
  'ACN',
  'CSCO',
  'LIN',
  'WFC',
  'MCD',
  'ABT',
]);

const ETF_SET = new Set<string>(TOP_ETF_SYMBOLS as unknown as string[]);

const EQUITY_SET = new Set(
  (TOP_EQUITY_SYMBOLS as unknown as string[]).flatMap((symbol) => {
    const upper = symbol.toUpperCase();
    const display = toDisplaySymbol(symbol).toUpperCase();
    return display === upper ? [upper] : [upper, display];
  }),
);

/** Короткие крипто-тикеры, которые иначе выглядят как акции США. */
const CRYPTO_CHART_TICKERS = new Set([
  'BTC',
  'ETH',
  'SOL',
  'XRP',
  'BNB',
  'DOGE',
  'AVAX',
  'LINK',
  'HYPE',
  'ADA',
  'DOT',
  'MATIC',
  'TON',
  'ZEN',
  'PENDLE',
]);

/** Тикеры HL/perp, которые на TV совпадают с акциями — в графиках как Bybit perp. */
const TV_PERP_TICKER_OVERRIDES: Record<string, string> = {
  WDC: 'BYBIT:WDCUSDT.P',
};

export function normalizeChartAsset(asset: string): string {
  return asset
    .replace(/\s*\([^)]*\)/g, '')
    .trim()
    .toUpperCase();
}

export function cryptoToTv(symbol: string): string {
  const base = normalizeChartAsset(symbol);
  if (!base) return 'BYBIT:BTCUSDT.P';
  if (base.includes(':')) return base;
  const pair = base.endsWith('USDT') ? base : `${base}USDT`;
  return `BYBIT:${pair}.P`;
}

export function commodityToTv(symbol: string): string {
  const base = normalizeChartAsset(symbol);
  return TV_COMMODITY[base] ?? `TVC:${base}`;
}

export function equityToTv(yahooOrDisplay: string): string {
  const raw = yahooOrDisplay.trim();
  const display = toDisplaySymbol(raw);
  const ticker = display.replace(/-/g, '.');
  const lookup = raw.toUpperCase();
  if (NYSE_SYMBOLS.has(lookup) || NYSE_SYMBOLS.has(display.toUpperCase())) {
    return `NYSE:${ticker}`;
  }
  return `NASDAQ:${ticker}`;
}

export function etfToTv(symbol: string): string {
  return `AMEX:${symbol.toUpperCase()}`;
}

export function indexToTv(yahooSymbol: string): string {
  if (INDEX_TV[yahooSymbol]) return INDEX_TV[yahooSymbol];
  const display = toDisplaySymbol(yahooSymbol);
  return `TVC:${display}`;
}

/** Журнальный тикер → символ TradingView. */
export function toTradingViewSymbol(asset: string): string {
  const base = normalizeChartAsset(asset);
  if (!base) return 'BYBIT:BTCUSDT.P';
  const perpOverride = TV_PERP_TICKER_OVERRIDES[base];
  if (perpOverride) return perpOverride;
  if (TV_COMMODITY[base]) return TV_COMMODITY[base];
  if (base.includes(':')) return asset.trim();
  if (base.startsWith('^') || INDEX_TV[base]) return indexToTv(base);
  if (ETF_SET.has(base)) return etfToTv(base);
  if (base.endsWith('.P')) return base.startsWith('BYBIT:') ? base : `BYBIT:${base}`;
  if (/^[A-Z]{1,5}$/.test(base) && !base.endsWith('USDT')) {
    if (CRYPTO_CHART_TICKERS.has(base)) return cryptoToTv(base);
    if (EQUITY_SET.has(base) || NYSE_SYMBOLS.has(base)) return equityToTv(base);
    // Альты вроде ZEN нет в топе CoinGecko — иначе уходили бы в несуществующий NASDAQ:ZEN.
    return cryptoToTv(base);
  }
  return cryptoToTv(base);
}

export function tvSymbolLabel(symbol: string): string {
  const parts = symbol.split(':');
  return parts.length > 1 ? parts[parts.length - 1] : symbol;
}

const LEGACY_TV_FIX: Record<string, string> = {
  'TVC:COPPER': 'OANDA:XCUUSD',
  'COMEX:HG1!': 'OANDA:XCUUSD',
  'AMEX:COPX': 'OANDA:XCUUSD',
};

export function fixLegacyTvSymbol(symbol: string): string {
  const trimmed = symbol.trim();
  const fixed = LEGACY_TV_FIX[trimmed.toUpperCase()];
  return fixed ?? trimmed;
}

export function tradingViewChartUrl(symbol: string, interval?: string): string {
  const params = new URLSearchParams();
  params.set('symbol', symbol.trim());
  const iv = interval?.trim();
  if (iv) params.set('interval', iv);
  return `https://www.tradingview.com/chart/?${params.toString()}`;
}

export function symbolLabelFromCatalog(symbol: string, name?: string): string {
  if (name && name !== symbol) return `${symbol} · ${name}`;
  return symbol;
}

export { DISPLAY_SYMBOL, SYMBOL_LABELS, toDisplaySymbol };
