import {
  STORAGE_TYPE_LABELS,
  roundHoldingAmount,
  type StorageLocationType,
} from '@/portfolioTypes';
import { extractExchangeFromFileName } from '@/cmcPortfolioImport';
import { normalizeSpotPurchase, type SpotLotSide, type SpotPurchase } from '@/spotTypes';
import { getSpotPurchaseKey, prepareSpotPurchasesBeforeSave } from '@/domain/spotDomain';

export type SpotImportResult = {
  purchases: SpotPurchase[];
  skipped: number;
  errors: string[];
};

export type SpotCsvImportOptions = {
  fileName?: string;
};

type SpotCsvField =
  | 'asset'
  | 'purchaseDate'
  | 'storageType'
  | 'storageLabel'
  | 'purchasePrice'
  | 'amount'
  | 'note'
  | 'side';

const STORAGE_TYPE_ALIASES: Record<string, StorageLocationType> = {
  exchange: 'exchange',
  биржа: 'exchange',
  hot_wallet: 'hot_wallet',
  hotwallet: 'hot_wallet',
  'hot wallet': 'hot_wallet',
  'горячий кошелёк': 'hot_wallet',
  'горячий кошелек': 'hot_wallet',
  cold_wallet: 'cold_wallet',
  coldwallet: 'cold_wallet',
  'cold wallet': 'cold_wallet',
  'холодный кошелёк': 'cold_wallet',
  'холодный кошелек': 'cold_wallet',
  dex: 'dex',
  defi: 'defi',
  other: 'other',
  другое: 'other',
};

const INFER_FIELDS: SpotCsvField[] = [
  'purchaseDate',
  'asset',
  'side',
  'storageType',
  'storageLabel',
  'purchasePrice',
  'amount',
  'note',
];

function parseCsvLine(line: string, sep = ','): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === sep && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current.trim());
  return fields;
}

function detectSeparator(headerLine: string): ',' | ';' | '\t' {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semicolons = (headerLine.match(/;/g) ?? []).length;
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  if (tabs > semicolons && tabs > commas) return '\t';
  return semicolons > commas ? ';' : ',';
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, ' ');
}

function looksLikeCmcTransactionHeader(headers: string[]): boolean {
  const h = headers.map(normalizeHeader);
  const hasDate = h.some((x) => x.startsWith('date'));
  const hasToken = h.some((x) => x === 'token' || x === 'coin');
  const hasType = h.some((x) => x === 'type' || x === 'action');
  const hasAmount = h.some((x) => x === 'amount' || x.startsWith('amount'));
  return hasDate && hasToken && hasType && hasAmount;
}

function mapHeader(header: string, format: 'standard' | 'cmc'): SpotCsvField | null {
  const key = normalizeHeader(header);
  const compact = key.replace(/\s+/g, '_');

  if (
    ['asset', 'coin', 'symbol', 'монета', 'тикер', 'ticker', 'token'].includes(compact) ||
    key === 'монета'
  ) {
    return 'asset';
  }
  if (
    key.startsWith('date') ||
    ['purchase_date', 'purchasedate', 'дата', 'дата_покупки'].includes(compact) ||
    key === 'дата покупки'
  ) {
    return 'purchaseDate';
  }
  if (
    ['storage_type', 'storagetype', 'тип_места', 'тип_хранения'].includes(compact) ||
    key === 'тип места' ||
    key === 'тип хранения'
  ) {
    return 'storageType';
  }
  if (
    ['type', 'action', 'side', 'transaction', 'операция', 'тип_операции'].includes(compact) ||
    key === 'тип операции' ||
    (format === 'cmc' && (key === 'type' || key === 'action'))
  ) {
    return 'side';
  }
  if (format === 'standard' && (compact === 'type' || key === 'тип')) {
    return 'storageType';
  }
  if (
    [
      'storage_label',
      'storagelabel',
      'location',
      'venue',
      'place',
      'место',
      'название',
      'label',
      'exchange',
      'биржа',
    ].includes(compact) ||
    key === 'место покупки' ||
    key === 'название места'
  ) {
    return 'storageLabel';
  }
  if (
    key.includes('price') ||
    ['purchase_price', 'purchaseprice', 'цена', 'цена_покупки'].includes(compact) ||
    key === 'цена покупки'
  ) {
    return 'purchasePrice';
  }
  if (['amount', 'quantity', 'qty', 'количество', 'объём', 'объем'].includes(compact)) {
    return 'amount';
  }
  if (['note', 'comment', 'notes', 'заметка', 'комментарий'].includes(compact)) {
    return 'note';
  }
  return null;
}

function looksLikeHeader(fields: string[]): boolean {
  let matches = 0;
  for (const field of fields) {
    const mapped = mapHeader(field, 'standard');
    if (!mapped) continue;
    const value = field.trim();
    if (mapped !== 'purchaseDate' && parsePurchaseDate(value)) return false;
    if (
      mapped !== 'purchasePrice' &&
      mapped !== 'amount' &&
      parseDecimal(value) > 0
    ) {
      return false;
    }
    if (mapped !== 'asset' && looksLikeTicker(value) && mapHeader(value, 'standard') == null) {
      return false;
    }
    matches += 1;
  }
  return matches >= 2;
}

function parseDecimal(value: string): number {
  let normalized = value.trim().replace(/\s/g, '');
  if (!normalized || normalized === '--' || normalized === '-') return 0;

  normalized = normalized.replace(/^[$€£₽]/, '').replace(/%$/, '');

  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(normalized) && !normalized.includes('.')) {
    normalized = normalized.replace(',', '.');
  } else {
    normalized = normalized.replace(/,/g, '');
  }

  const n = parseFloat(normalized);
  return Number.isFinite(n) ? n : 0;
}

function parsePurchaseDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoDate = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDate) return isoDate[1];

  const ru = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (ru) return `${ru[3]}-${ru[2]}-${ru[1]}`;

  const eu = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (eu) return `${eu[3]}-${eu[2]}-${eu[1]}`;

  return null;
}

function parseStorageType(value: string): StorageLocationType | null {
  const key = normalizeHeader(value).replace(/\s+/g, ' ');
  const compact = key.replace(/\s+/g, '_');
  if (STORAGE_TYPE_ALIASES[key]) return STORAGE_TYPE_ALIASES[key];
  if (STORAGE_TYPE_ALIASES[compact]) return STORAGE_TYPE_ALIASES[compact];
  for (const [type, label] of Object.entries(STORAGE_TYPE_LABELS) as [
    StorageLocationType,
    string,
  ][]) {
    if (normalizeHeader(label) === key) return type;
  }
  return null;
}

function parseSideRaw(value: string): SpotLotSide | null {
  const v = value
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ');
  if (!v) return null;
  if (['buy', 'purchase', 'покупка', 'bought', 'transfer in', 'in', 'receive', 'received', 'deposit'].includes(v)) {
    return 'buy';
  }
  if (['sell', 'sale', 'продажа', 'sold', 'transfer out', 'out', 'send', 'sent', 'withdrawal'].includes(v)) {
    return 'sell';
  }
  if (v.includes('transfer in') || v.includes('incoming')) return 'buy';
  if (v.includes('transfer out') || v.includes('outgoing')) return 'sell';
  if (v.includes('airdrop') || v.includes('reward') || v.includes('staking')) return 'buy';
  return null;
}

function looksLikeAssetTicker(value: string): boolean {
  const trimmed = value.trim();
  if (!looksLikeTicker(trimmed)) return false;
  if (/[a-z]/.test(trimmed)) return false;
  return true;
}

function looksLikeTicker(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || parsePurchaseDate(trimmed) || parseSideRaw(trimmed) || parseStorageType(trimmed)) {
    return false;
  }
  if (/^\d+([.,]\d+)?$/.test(trimmed.replace(/\s/g, ''))) return false;
  if (/^[\u4e00-\u9fff]+$/.test(trimmed)) return true;
  const upper = trimmed.toUpperCase();
  return /^[A-Z0-9][A-Z0-9.-]{0,20}$/.test(upper) && /[A-Z0-9]/.test(upper);
}

function parseAssetToken(raw: string): string {
  const trimmed = raw.trim().replace(/^"|"$/g, '');
  const match = trimmed.match(/^(.*)\s+\(([^()]+)\)\s*$/);
  if (match?.[2]) return match[2].trim().toUpperCase();
  return trimmed.toUpperCase();
}

function defaultStorage(
  fileName?: string,
  note?: string,
): { storageType: StorageLocationType; storageLabel: string } {
  const fromFile = extractExchangeFromFileName(fileName ?? '');
  if (fromFile) return { storageType: 'exchange', storageLabel: fromFile };
  const text = note?.trim();
  if (text) return { storageType: 'exchange', storageLabel: text.slice(0, 80) };
  return { storageType: 'exchange', storageLabel: 'CSV Import' };
}

function assignBestColumn(
  field: SpotCsvField,
  scores: Record<SpotCsvField, number[]>,
  mapping: (SpotCsvField | null)[],
  assigned: Set<number>,
): void {
  let bestIdx = -1;
  let bestScore = 0;
  for (let j = 0; j < scores[field].length; j += 1) {
    if (assigned.has(j)) continue;
    const score = scores[field][j] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = j;
    }
  }
  if (bestIdx >= 0 && bestScore > 0) {
    mapping[bestIdx] = field;
    assigned.add(bestIdx);
  }
}

function inferColumnMapping(sampleRows: string[][]): (SpotCsvField | null)[] {
  const colCount = Math.max(0, ...sampleRows.map((row) => row.length));
  if (colCount === 0) return [];

  const scores = Object.fromEntries(INFER_FIELDS.map((field) => [field, Array(colCount).fill(0)])) as Record<
    SpotCsvField,
    number[]
  >;

  for (const row of sampleRows) {
    for (let j = 0; j < row.length; j += 1) {
      const val = (row[j] ?? '').trim();
      if (!val) continue;
      if (parsePurchaseDate(val)) scores.purchaseDate[j] += 2;
      if (looksLikeAssetTicker(val)) scores.asset[j] += 2;
      if (parseSideRaw(val)) scores.side[j] += 2;
      if (parseStorageType(val)) scores.storageType[j] += 2;
      const num = parseDecimal(val);
      if (num > 0) {
        scores.purchasePrice[j] += 1;
        scores.amount[j] += 1;
      }
      if (
        val.length > 1 &&
        !parsePurchaseDate(val) &&
        !looksLikeTicker(val) &&
        !parseSideRaw(val) &&
        !parseStorageType(val) &&
        num <= 0
      ) {
        scores.storageLabel[j] += 1;
      }
    }
  }

  const mapping: (SpotCsvField | null)[] = Array(colCount).fill(null);
  const assigned = new Set<number>();

  for (const field of ['purchaseDate', 'asset', 'side', 'storageType', 'storageLabel'] as SpotCsvField[]) {
    assignBestColumn(field, scores, mapping, assigned);
  }

  const numericCols: number[] = [];
  for (let j = 0; j < colCount; j += 1) {
    if (assigned.has(j)) continue;
    const numericHits = sampleRows.filter((row) => parseDecimal(row[j] ?? '') > 0).length;
    if (numericHits >= Math.max(1, Math.floor(sampleRows.length / 2))) numericCols.push(j);
  }

  if (numericCols.length >= 1) {
    mapping[numericCols[0]] = 'purchasePrice';
    assigned.add(numericCols[0]);
  }
  if (numericCols.length >= 2) {
    mapping[numericCols[1]] = 'amount';
    assigned.add(numericCols[1]);
  }

  return mapping;
}

function fieldValue(
  fields: string[],
  mapped: (SpotCsvField | null)[],
  field: SpotCsvField,
  fallbackIndex: number,
): string {
  const mappedIndex = mapped.indexOf(field);
  if (mappedIndex >= 0) return fields[mappedIndex] ?? '';
  if (!mapped.some(Boolean)) return fields[fallbackIndex] ?? '';
  return '';
}

function parseAssetHeaderRow(fields: string[]): string | null {
  const nonEmpty = fields.map((field) => field.trim()).filter(Boolean);
  if (nonEmpty.length === 1) {
    const token = nonEmpty[0];
    if (looksLikeTicker(token)) return parseAssetToken(token);
  }

  const first = fields[0]?.trim();
  if (first && looksLikeTicker(first) && fields.slice(1).every((field) => !field.trim())) {
    return parseAssetToken(first);
  }

  return null;
}

function isCommentLine(line: string): boolean {
  return /^\s*#/.test(line);
}

type RowContext = {
  asset?: string;
  cmcFormat: boolean;
  fileName?: string;
};

function rowToPurchase(
  fields: string[],
  mapped: (SpotCsvField | null)[],
  lineNo: number,
  errors: string[],
  context: RowContext,
): SpotPurchase | null {
  const hasAssetColumn = mapped.includes('asset');
  const assetRaw = fieldValue(fields, mapped, 'asset', 0).trim();
  let asset = '';
  if (hasAssetColumn && assetRaw) {
    asset = parseAssetToken(assetRaw);
  } else if (context.asset) {
    asset = parseAssetToken(context.asset);
  } else if (assetRaw) {
    asset = parseAssetToken(assetRaw);
  }
  if (!looksLikeTicker(asset) && context.asset) {
    asset = parseAssetToken(context.asset);
  }
  const purchaseDate = parsePurchaseDate(fieldValue(fields, mapped, 'purchaseDate', 1));
  const storageTypeRaw = fieldValue(fields, mapped, 'storageType', 2).trim();
  const storageLabelRaw = fieldValue(fields, mapped, 'storageLabel', 3).trim();
  const purchasePrice = parseDecimal(fieldValue(fields, mapped, 'purchasePrice', 4));
  const amount = parseDecimal(fieldValue(fields, mapped, 'amount', 5));
  const noteRaw = fieldValue(fields, mapped, 'note', 6).trim();
  const sideRaw = fieldValue(fields, mapped, 'side', 2).trim();
  const side = parseSideRaw(sideRaw) ?? 'buy';

  if (!asset) return null;
  if (!purchaseDate) {
    errors.push(`Строка ${lineNo}: неверная дата «${fieldValue(fields, mapped, 'purchaseDate', 1)}»`);
    return null;
  }

  let storageType = parseStorageType(storageTypeRaw);
  let storageLabel = storageLabelRaw;
  if (!storageType || !storageLabel) {
    const fallback = defaultStorage(context.fileName, noteRaw || storageLabelRaw);
    storageType = storageType ?? fallback.storageType;
    storageLabel = storageLabel || fallback.storageLabel;
  }

  if (purchasePrice <= 0) {
    errors.push(`Строка ${lineNo}: цена покупки должна быть больше 0`);
    return null;
  }
  if (amount <= 0) {
    errors.push(`Строка ${lineNo}: количество должно быть больше 0`);
    return null;
  }

  return normalizeSpotPurchase({
    id: crypto.randomUUID(),
    asset,
    purchaseDate,
    storageType,
    storageLabel,
    purchasePrice,
    amount: roundHoldingAmount(amount),
    side,
    note: noteRaw || undefined,
  });
}

function findHeaderRowIndex(lines: string[], sep: ',' | ';' | '\t'): number {
  for (let i = 0; i < Math.min(lines.length, 30); i += 1) {
    const fields = parseCsvLine(lines[i], sep);
    if (looksLikeHeader(fields) || looksLikeCmcTransactionHeader(fields)) return i;
  }
  return 0;
}

export function parseSpotCsv(text: string, options: SpotCsvImportOptions = {}): SpotImportResult {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() && !isCommentLine(line));

  const purchases: SpotPurchase[] = [];
  const errors: string[] = [];
  let skipped = 0;

  if (lines.length === 0) {
    return { purchases, skipped, errors: ['Файл пуст'] };
  }

  const sep = detectSeparator(lines[0]);
  const headerIdx = findHeaderRowIndex(lines, sep);
  const headerFields = parseCsvLine(lines[headerIdx], sep);
  const cmcFormat = looksLikeCmcTransactionHeader(headerFields);
  const format: 'standard' | 'cmc' = cmcFormat ? 'cmc' : 'standard';
  const hasHeader = looksLikeHeader(headerFields) || cmcFormat;
  const mappedFromHeader = hasHeader ? headerFields.map((header) => mapHeader(header, format)) : [];

  const dataLines = hasHeader ? lines.slice(headerIdx + 1) : lines;
  const sampleRows = dataLines
    .slice(0, 20)
    .map((line) => parseCsvLine(line, sep))
    .filter((fields) => !parseAssetHeaderRow(fields));

  const mapped =
    hasHeader && mappedFromHeader.some(Boolean)
      ? mappedFromHeader
      : inferColumnMapping(sampleRows.length > 0 ? sampleRows : dataLines.slice(0, 5).map((line) => parseCsvLine(line, sep)));

  const context: RowContext = {
    cmcFormat,
    fileName: options.fileName,
  };

  for (let i = 0; i < dataLines.length; i += 1) {
    const lineNo = (hasHeader ? headerIdx + 1 : 0) + i + 1;
    const fields = parseCsvLine(dataLines[i], sep);
    if (fields.every((field) => !field.trim())) {
      skipped += 1;
      continue;
    }

    const headerAsset = parseAssetHeaderRow(fields);
    if (headerAsset) {
      context.asset = headerAsset;
      skipped += 1;
      continue;
    }

    const purchase = rowToPurchase(fields, mapped, lineNo, errors, context);
    if (purchase) purchases.push(purchase);
    else skipped += 1;
  }

  if (purchases.length === 0 && errors.length === 0) {
    errors.push(
      'Не удалось прочитать транзакции. Поддерживаются: плоский CSV (дата, монета, место, цена, кол-во) или блоки «монета + сделки».',
    );
  }

  return { purchases, skipped, errors };
}

export function mergeSpotPurchases(
  existing: SpotPurchase[],
  imported: SpotPurchase[],
  mode: 'append' | 'replace',
): SpotPurchase[] {
  if (mode === 'replace') return imported;
  const seen = new Set(existing.map(getSpotPurchaseKey));
  const merged = [...existing];
  for (const purchase of imported) {
    const key = getSpotPurchaseKey(purchase);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(purchase);
  }
  return prepareSpotPurchasesBeforeSave(merged);
}

export const SPOT_CSV_TEMPLATE = `# Формат 1: плоский список
asset,purchaseDate,storageType,storageLabel,purchasePrice,amount,note,side
BTC,2025-01-15,exchange,Binance,95000,0.01,,buy
ETH,2025-02-20,dex,Hyperliquid,3200,1.5,spot buy,buy

# Формат 2: монета и транзакции под ней
MARSCOIN
2025-03-01,dex,Dexscreener,0.12,5000,,buy
2025-03-15,exchange,OKX,0.15,2000,,sell

# Формат 3: CoinMarketCap (Date, Token, Type, Price, Amount)
Date (UTC+0:00),Token,Type,Price (USD),Amount,Notes
2025-01-10 12:00:00,BTC,buy,92000,0.001,Binance
`;

export function downloadSpotCsvTemplate(): void {
  const blob = new Blob([SPOT_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'spot-purchases-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
