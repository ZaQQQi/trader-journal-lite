import {
  type Trade,
  type TradeInput,
  type Market,
  type QuoteUnit,
  type TradeSide,
  type InstrumentType,
  calcPositionValue,
  migrateTrade,
  roundSize,
} from '@/types';
import {
  HYPERLIQUID_VENUE,
  aggregateHyperliquidFills,
  cleanAsset,
  inferMarket,
  parseHyperliquidDir,
  type HyperliquidFill,
} from '@/hyperliquidFills';

export type CsvImportResult = {
  trades: Trade[];
  errors: string[];
  skipped: number;
  closedCount: number;
  openCount: number;
};

type Field = keyof TradeInput;

const COLUMN_MAP: Record<string, Field> = {
  market: 'market',
  рынок: 'market',
  asset: 'asset',
  актив: 'asset',
  symbol: 'asset',
  ticker: 'asset',
  coin: 'asset',
  venue: 'venue',
  биржа: 'venue',
  dex: 'venue',
  side: 'side',
  направление: 'side',
  direction: 'side',
  entrydate: 'entryDate',
  entry_date: 'entryDate',
  'дата входа': 'entryDate',
  time: 'entryDate',
  entryprice: 'entryPrice',
  entry_price: 'entryPrice',
  'цена входа': 'entryPrice',
  px: 'entryPrice',
  price: 'entryPrice',
  size: 'size',
  sz: 'size',
  instrumenttype: 'instrumentType',
  instrument_type: 'instrumentType',
  instrument: 'instrumentType',
  product: 'instrumentType',
  producttype: 'instrumentType',
  'product type': 'instrumentType',
  margin: 'margin',
  leverage: 'leverage',
  плечо: 'leverage',
  'кредитное плечо': 'leverage',
  quotevolume: 'quoteVolume',
  quote_volume: 'quoteVolume',
  positionvalue: 'quoteVolume',
  position_value: 'quoteVolume',
  'position value': 'quoteVolume',
  ntl: 'quoteVolume',
  notional: 'quoteVolume',
  quoteunit: 'quoteUnit',
  quote_unit: 'quoteUnit',
  exitdate: 'exitDate',
  exit_date: 'exitDate',
  'дата выхода': 'exitDate',
  exitprice: 'exitPrice',
  exit_price: 'exitPrice',
  'цена выхода': 'exitPrice',
  fee: 'fee',
  комиссия: 'fee',
  note: 'note',
  заметка: 'note',
  comment: 'note',
};

type ExtraField = 'hyperliquid_dir' | 'hyperliquid_closedpnl';

type MappedField = Field | ExtraField;

const EXTRA_COLUMN_MAP: Record<string, ExtraField> = {
  dir: 'hyperliquid_dir',
  closedpnl: 'hyperliquid_closedpnl',
  closed_pnl: 'hyperliquid_closedpnl',
};

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, '');
}

function mapHeader(h: string): MappedField | null {
  const raw = normalizeHeader(h);
  if (COLUMN_MAP[raw]) return COLUMN_MAP[raw];
  const compact = raw.replace(/\s+/g, '');
  if (COLUMN_MAP[compact]) return COLUMN_MAP[compact];
  const underscored = raw.replace(/\s+/g, '_');
  if (COLUMN_MAP[underscored]) return COLUMN_MAP[underscored];
  if (EXTRA_COLUMN_MAP[compact]) return EXTRA_COLUMN_MAP[compact];
  if (EXTRA_COLUMN_MAP[underscored]) return EXTRA_COLUMN_MAP[underscored];
  return null;
}

function isHyperliquidExport(fields: (MappedField | null)[]): boolean {
  const set = new Set(fields.filter(Boolean));
  return set.has('asset') && set.has('entryPrice') && set.has('size') && set.has('hyperliquid_dir');
}

function detectSeparator(headerLine: string): string {
  const semi = (headerLine.match(/;/g) ?? []).length;
  const comma = (headerLine.match(/,/g) ?? []).length;
  return semi > comma ? ';' : ',';
}

function parseCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNum(raw: string): number | undefined {
  const s = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (!s) return undefined;
  const n = parseFloat(s);
  return Number.isNaN(n) ? undefined : n;
}

function parseMarket(raw: string): Market | undefined {
  const v = raw.trim().toLowerCase();
  if (['crypto', 'крипто', 'криптовалюты'].includes(v)) return 'crypto';
  if (['stocks', 'stock', 'акции', 'акция'].includes(v)) return 'stocks';
  if (['commodities', 'commodity', 'сырьё', 'сырье', 'металлы'].includes(v)) return 'commodities';
  return undefined;
}

function parseSide(raw: string): TradeSide | undefined {
  const v = raw.trim().toLowerCase();
  if (['long', 'l', 'лонг', 'buy'].includes(v)) return 'long';
  if (['short', 's', 'шорт', 'sell'].includes(v)) return 'short';
  return undefined;
}

function parseInstrumentType(raw: string): InstrumentType | undefined {
  const v = raw.trim().toLowerCase();
  if (['perp', 'perps', 'perpetual', 'perp-futures', 'фьюч', 'фьючерс'].includes(v)) return 'perp';
  if (['spot', 'cash', 'спот'].includes(v)) return 'spot';
  return undefined;
}

function parseQuoteUnit(raw: string): QuoteUnit | undefined {
  const v = raw.trim().toLowerCase();
  if (['usd', '$', 'usdt'].includes(v)) return v === 'usdt' ? 'usdt' : 'usd';
  if (v === 'usdc') return 'usdc';
  return undefined;
}

function parseDateTime(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;

  const hyperliquid = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hyperliquid) {
    const [, d, m, y, h, min, sec] = hyperliquid;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${min}:${sec}`;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00`;

  const dmy = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T00:00:00`;
  }
  return undefined;
}

function parseDate(raw: string): string | undefined {
  return parseDateTime(raw)?.slice(0, 10);
}

function finalizeTrade(input: TradeInput, rowNum: number, errors: string[]): Trade | null {
  if (!input.asset?.trim()) {
    errors.push(`Строка ${rowNum}: не указан актив`);
    return null;
  }
  if (!input.entryPrice || input.entryPrice <= 0) {
    errors.push(`Строка ${rowNum}: некорректная цена входа`);
    return null;
  }

  const quoteVolume = input.quoteVolume ?? calcPositionValue(input.margin, input.leverage);
  let size = input.size ?? 0;
  if (size <= 0 && quoteVolume != null && quoteVolume > 0) {
    size = roundSize(quoteVolume / input.entryPrice);
  }
  if (size <= 0 && !(quoteVolume && quoteVolume > 0)) {
    errors.push(`Строка ${rowNum}: укажите size или margin+leverage`);
    return null;
  }

  const partial: Partial<Trade> & { id: string } = {
    id: crypto.randomUUID(),
    market: input.market ?? 'crypto',
    instrumentType: input.instrumentType ?? 'perp',
    asset: input.asset.trim().toUpperCase(),
    venue: input.venue ?? '',
    dex: input.dex ?? input.venue ?? '',
    side: input.side ?? 'long',
    entryDate: input.entryDate ?? new Date().toISOString().slice(0, 10),
    entryPrice: input.entryPrice,
    size,
    quoteVolume,
    quoteUnit: input.quoteUnit ?? 'usd',
    margin: input.margin,
    leverage: input.leverage,
    exitDate: input.exitDate,
    exitPrice: input.exitPrice,
    fee: input.fee,
    note: input.note,
  };

  return migrateTrade(partial);
}

type RowMeta = {
  hyperliquid: boolean;
  isClose: boolean;
  closedPnl?: number;
  rawCoin?: string;
};

function rowToInput(
  values: string[],
  fields: (MappedField | null)[],
  rowNum: number,
  errors: string[],
  hyperliquid: boolean,
): { input: TradeInput; meta: RowMeta } | null {
  const input: TradeInput = {
    market: 'crypto',
    instrumentType: 'perp',
    asset: '',
    venue: hyperliquid ? HYPERLIQUID_VENUE : '',
    dex: hyperliquid ? HYPERLIQUID_VENUE : '',
    side: 'long',
    entryDate: new Date().toISOString().slice(0, 10),
    entryPrice: 0,
    size: 0,
    quoteUnit: 'usd',
  };

  const meta: RowMeta = { hyperliquid, isClose: false };

  fields.forEach((field, i) => {
    if (!field) return;
    const raw = values[i] ?? '';
    if (!raw.trim()) return;

    switch (field) {
      case 'market': {
        const m = parseMarket(raw);
        if (m) input.market = m;
        else errors.push(`Строка ${rowNum}: неизвестный рынок «${raw}»`);
        break;
      }
      case 'asset': {
        meta.rawCoin = raw.trim();
        input.asset = cleanAsset(raw);
        if (hyperliquid) input.market = inferMarket(raw);
        if (raw.includes('/USDC')) {
          input.quoteUnit = 'usdc';
          input.instrumentType = 'spot';
        }
        break;
      }
      case 'venue':
        input.venue = raw.trim();
        input.dex = raw.trim();
        break;
      case 'side': {
        const s = parseSide(raw);
        if (s) input.side = s;
        break;
      }
      case 'hyperliquid_dir': {
        const parsed = parseHyperliquidDir(raw);
        if (parsed.side) {
          input.side = parsed.side;
          meta.isClose = parsed.isClose;
        }
        break;
      }
      case 'entryDate': {
        const d = parseDate(raw);
        if (d) input.entryDate = d;
        break;
      }
      case 'exitDate': {
        const d = parseDate(raw);
        if (d) input.exitDate = d;
        break;
      }
      case 'entryPrice':
      case 'exitPrice':
      case 'size':
      case 'margin':
      case 'leverage':
      case 'quoteVolume':
      case 'fee': {
        const n = parseNum(raw);
        if (n != null) input[field] = n;
        break;
      }
      case 'hyperliquid_closedpnl': {
        const n = parseNum(raw);
        if (n != null) meta.closedPnl = n;
        break;
      }
      case 'quoteUnit': {
        const u = parseQuoteUnit(raw);
        if (u) input.quoteUnit = u;
        break;
      }
      case 'instrumentType': {
        const inst = parseInstrumentType(raw);
        if (inst) input.instrumentType = inst;
        break;
      }
      case 'note':
        input.note = raw.trim();
        break;
    }
  });

  return { input, meta };
}

function rowToHyperliquidFill(
  values: string[],
  fields: (MappedField | null)[],
  rowNum: number,
  errors: string[],
): HyperliquidFill | null {
  const row = rowToInput(values, fields, rowNum, errors, true);
  if (!row) return null;

  const { input, meta } = row;
  if (!input.asset || !input.entryPrice || input.entryPrice <= 0 || input.size <= 0) return null;

  const time = values[fields.indexOf('entryDate')] ?? '';
  const parsedTime = parseDateTime(time);
  if (!parsedTime) {
    errors.push(`Строка ${rowNum}: некорректная дата`);
    return null;
  }

  return {
    time: parsedTime,
    asset: input.asset,
    market: input.market,
    side: input.side,
    isClose: meta.isClose,
    isSpot: meta.rawCoin?.includes('/') ?? false,
    price: input.entryPrice,
    size: input.size,
    quoteVolume: input.quoteVolume,
    fee: input.fee ?? 0,
    closedPnl: meta.closedPnl,
    quoteUnit: input.quoteUnit,
    venue: input.venue,
  };
}

function countByStatus(trades: Trade[]): { closedCount: number; openCount: number } {
  let closedCount = 0;
  let openCount = 0;
  for (const trade of trades) {
    if (trade.exitPrice != null) closedCount++;
    else openCount++;
  }
  return { closedCount, openCount };
}

export function parseCsvTrades(text: string): CsvImportResult {
  const errors: string[] = [];
  const trades: Trade[] = [];
  let skipped = 0;

  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim());
  if (lines.length < 2) {
    return {
      trades: [],
      errors: ['Файл пуст или содержит только заголовок'],
      skipped: 0,
      closedCount: 0,
      openCount: 0,
    };
  }

  const sep = detectSeparator(lines[0]);
  const headers = parseCsvLine(lines[0], sep);
  const fields = headers.map((h) => mapHeader(h));
  const hyperliquid = isHyperliquidExport(fields);

  if (!fields.some(Boolean)) {
    return {
      trades: [],
      errors: [
        'Не распознаны колонки. Используйте шаблон журнала (asset, entryPrice, size…) или экспорт Hyperliquid (time, coin, dir, px, sz…).',
      ],
      skipped: 0,
      closedCount: 0,
      openCount: 0,
    };
  }

  if (hyperliquid) {
    const fills: HyperliquidFill[] = [];
    for (let i = 1; i < lines.length; i++) {
      const values = parseCsvLine(lines[i], sep);
      if (values.every((v) => !v.trim())) continue;
      const fill = rowToHyperliquidFill(values, fields, i + 1, errors);
      if (fill) fills.push(fill);
      else skipped++;
    }
    trades.push(...aggregateHyperliquidFills(fills));
    const { closedCount, openCount } = countByStatus(trades);
    return { trades, errors, skipped, closedCount, openCount };
  }

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i], sep);
    if (values.every((v) => !v.trim())) continue;

    const rowNum = i + 1;
    const row = rowToInput(values, fields, rowNum, errors, hyperliquid);
    if (!row) {
      skipped++;
      continue;
    }

    const input = row.input;
    const trade = finalizeTrade(input, rowNum, errors);
    if (trade) trades.push(trade);
    else skipped++;
  }

  const { closedCount, openCount } = countByStatus(trades);
  return { trades, errors, skipped, closedCount, openCount };
}

export const CSV_TEMPLATE = `asset,market,instrumentType,venue,side,entryDate,entryPrice,size,margin,leverage,exitDate,exitPrice,fee,note
BTC,crypto,perp,Hyperliquid · Hyperliquid,long,2026-01-15,60000,0.01,100,10,,,5,Пример perp
HYPE,crypto,spot,Hyperliquid · Hyperliquid,long,2026-01-20,60,3,,,2026-01-25,65,0.5,Пример spot
`;

export function downloadCsvTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'trades-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
