import { type CryptoHolding, type StorageLocationType, parseHolding } from '@/portfolioTypes';
import { resolveAssetSymbol } from '@/cryptoPrices';

export type CmcPortfolioImportOptions = {
  /** Имя файла — для определения биржи (например Dzengi.com_with_portfolio_overview.csv). */
  fileName?: string;
};

export type CmcPortfolioImportResult = {
  holdings: CryptoHolding[];
  errors: string[];
  skipped: number;
  detectedHeaders?: string[];
  format?: 'transactions' | 'snapshot' | 'overview' | 'unknown';
  storageLabel?: string;
};

type CmcColumn =
  'date' | 'token' | 'type' | 'price' | 'amount' | 'fee' | 'note' | 'symbol' | 'balance';

const COLUMN_MAP: Record<string, CmcColumn> = {
  date: 'date',
  token: 'token',
  coin: 'token',
  name: 'token',
  cryptocurrency: 'token',
  asset: 'token',
  type: 'type',
  action: 'type',
  transaction: 'type',
  'transaction type': 'type',
  price: 'price',
  'price per coin': 'price',
  'price per token': 'price',
  'price (usd)': 'price',
  amount: 'amount',
  quantity: 'amount',
  'amount of coins': 'amount',
  'amount of tokens': 'amount',
  'quantity owned': 'amount',
  'no. of coins': 'amount',
  'number of coins': 'amount',
  coins: 'amount',
  qty: 'amount',
  fee: 'fee',
  fees: 'fee',
  note: 'note',
  notes: 'note',
  comment: 'note',
  comments: 'note',
  symbol: 'symbol',
  ticker: 'symbol',
  balance: 'balance',
  holdings: 'balance',
  'holdings amount': 'balance',
  'coins owned': 'balance',
};

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, ' ');
}

function isValueColumn(raw: string): boolean {
  return (
    raw.includes('usd') ||
    raw.includes('value') ||
    raw.includes('price') ||
    raw.includes('%') ||
    raw.includes('profit') ||
    raw.includes('p/l') ||
    raw.includes('pnl') ||
    raw.includes('market cap') ||
    raw.includes('volume')
  );
}

function mapHeader(h: string): CmcColumn | null {
  const raw = normalizeHeader(h);
  if (!raw || raw === '#' || raw === 'no' || raw === 'no.') return null;
  if (COLUMN_MAP[raw]) return COLUMN_MAP[raw];
  if (raw.startsWith('date')) return 'date';
  if (raw.includes('price')) return 'price';
  if (raw.includes('fee') && !raw.includes('currency')) return 'fee';
  if (raw.includes('note') || raw.includes('comment')) return 'note';
  if (raw.includes('symbol') || raw === 'ticker') return 'symbol';
  if (
    (raw.includes('balance') ||
      raw.includes('holding') ||
      raw.includes('quantity') ||
      raw.includes('coins owned')) &&
    !isValueColumn(raw)
  ) {
    if (raw.includes('quantity') || raw.includes('coins')) return 'amount';
    return 'balance';
  }
  if ((raw.includes('amount') || raw === 'qty') && !isValueColumn(raw)) return 'amount';
  if (raw === 'token' || (raw.includes('token') && !raw.includes('fee'))) return 'token';
  if (raw.includes('coin') || raw.includes('crypto')) return 'token';
  if (
    raw === 'type' ||
    raw.includes('transaction type') ||
    (raw.includes('action') && !raw.includes('transaction'))
  ) {
    return 'type';
  }
  return null;
}

function detectSeparator(headerLine: string): string {
  const semi = (headerLine.match(/;/g) ?? []).length;
  const comma = (headerLine.match(/,/g) ?? []).length;
  const tab = (headerLine.match(/\t/g) ?? []).length;
  if (tab > semi && tab > comma) return '\t';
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

function splitCsvRecords(content: string): string[] {
  const records: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && content[i + 1] === '\n') i++;
      if (current.trim()) records.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) records.push(current);
  return records;
}

function parseNum(raw: string): number | undefined {
  let s = raw.trim();
  if (!s || s === '--' || s === '-' || s === 'N/A' || s === 'n/a') return undefined;

  s = s
    .replace(/\s/g, '')
    .replace(/^[$€£₽]/, '')
    .replace(/%$/, '');

  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(s) && !s.includes('.')) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }

  const n = parseFloat(s);
  return Number.isNaN(n) ? undefined : n;
}

function parseTokenField(raw: string): { asset: string; label: string } {
  const trimmed = raw.trim().replace(/^"|"$/g, '');
  const match = trimmed.match(/^(.*)\s+\(([^()]+)\)\s*$/);
  if (match) {
    return {
      label: match[1].trim(),
      asset: match[2].trim().toUpperCase(),
    };
  }
  const upper = trimmed.toUpperCase();
  if (/^[A-Z0-9.-]{2,15}$/.test(upper)) {
    return { asset: upper, label: trimmed };
  }
  return { asset: upper, label: trimmed };
}

function parseTransactionType(raw: string): 'buy' | 'sell' | 'transfer_in' | 'transfer_out' | null {
  const v = raw.trim().toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ');
  if (['buy', 'purchase', 'покупка', 'bought'].includes(v)) return 'buy';
  if (['sell', 'sale', 'продажа', 'sold'].includes(v)) return 'sell';
  if (
    v.includes('transfer in') ||
    v.includes('transferin') ||
    v === 'in' ||
    v === 'receive' ||
    v === 'received' ||
    v === 'deposit' ||
    v.includes('incoming')
  ) {
    return 'transfer_in';
  }
  if (
    v.includes('transfer out') ||
    v.includes('transferout') ||
    v === 'out' ||
    v === 'send' ||
    v === 'sent' ||
    v === 'withdrawal' ||
    v.includes('outgoing')
  ) {
    return 'transfer_out';
  }
  if (
    v.includes('airdrop') ||
    v.includes('reward') ||
    v.includes('mining') ||
    v.includes('staking') ||
    v.includes('interest')
  ) {
    return 'buy';
  }
  return null;
}

function inferStorageFromNote(
  note?: string,
  defaultLabel?: string,
): { storageType: StorageLocationType; storageLabel: string } {
  if (defaultLabel?.trim()) {
    return { storageType: 'exchange', storageLabel: defaultLabel.trim() };
  }
  const text = note?.trim() ?? '';
  if (!text) {
    return { storageType: 'exchange', storageLabel: 'CoinMarketCap' };
  }
  return { storageType: 'exchange', storageLabel: text.slice(0, 80) };
}

/** Dzengi.com_with_portfolio_overview.csv → Dzengi.com */
export function extractExchangeFromFileName(fileName: string): string | undefined {
  const base = fileName
    .replace(/^.*[/\\]/, '')
    .replace(/\.csv$/i, '')
    .trim();
  if (!base) return undefined;

  const overviewMatch = base.match(/^(.+?)_with_portfolio_overview$/i);
  if (overviewMatch?.[1]) return overviewMatch[1].trim();

  const portfolioMatch = base.match(/^(.+?)_portfolio(?:_overview)?$/i);
  if (portfolioMatch?.[1]) return portfolioMatch[1].trim();

  return undefined;
}

function holdingFromParts(
  asset: string,
  amount: number,
  options?: { note?: string; storageLabel?: string },
): CryptoHolding | null {
  if (!asset || amount <= 0) return null;
  const symbol = resolveAssetSymbol(asset);
  const { storageType, storageLabel } = inferStorageFromNote(options?.note, options?.storageLabel);
  return parseHolding({
    id: crypto.randomUUID(),
    asset: symbol,
    amount,
    storageType,
    storageLabel,
    note: options?.note?.trim() || undefined,
  });
}

function isTransactionExport(fields: (CmcColumn | null)[]): boolean {
  return fields.includes('type');
}

function isSnapshotExport(fields: (CmcColumn | null)[]): boolean {
  const hasQuantity = fields.includes('amount') || fields.includes('balance');
  const hasAsset = fields.includes('symbol') || fields.includes('token');
  return hasAsset && hasQuantity && !fields.includes('type');
}

function looksLikeCmcTransactionHeader(headers: string[]): boolean {
  const h = headers.map(normalizeHeader);
  const hasDate = h.some((x) => x.startsWith('date'));
  const hasToken = h.some((x) => x === 'token');
  const hasType = h.some((x) => x === 'type');
  const hasAmount = h.some((x) => x === 'amount' || x.startsWith('amount'));
  return hasDate && hasToken && hasType && hasAmount;
}

function isPortfolioOverviewHeader(headers: string[]): boolean {
  const h = headers.map(normalizeHeader);
  return h.includes('name') && h.includes('amount') && h.some((x) => x.includes('holdings'));
}

function findHeaderRowIndex(records: string[]): number {
  for (let i = 0; i < Math.min(records.length, 30); i++) {
    const sep = detectSeparator(records[i]);
    const headers = parseCsvLine(records[i], sep);
    const fields = headers.map((h) => mapHeader(h));
    if (
      isTransactionExport(fields) ||
      isSnapshotExport(fields) ||
      looksLikeCmcTransactionHeader(headers) ||
      isPortfolioOverviewHeader(headers)
    ) {
      return i;
    }
  }
  return 0;
}

type ParsedRow = {
  asset: string;
  amount: number;
  typeRaw: string;
  note?: string;
};

function parseRowFromMapping(values: string[], fields: (CmcColumn | null)[]): ParsedRow {
  let asset = '';
  let amount = 0;
  let typeRaw = '';
  let note: string | undefined;

  fields.forEach((field, idx) => {
    const raw = values[idx] ?? '';
    if (!raw.trim() || !field) return;
    switch (field) {
      case 'token': {
        const parsed = parseTokenField(raw);
        asset = parsed.asset;
        break;
      }
      case 'symbol':
        asset = raw.trim().toUpperCase();
        break;
      case 'type':
        typeRaw = raw.trim();
        break;
      case 'amount':
      case 'balance':
        amount = parseNum(raw) ?? 0;
        break;
      case 'note':
        note = raw.trim();
        break;
    }
  });

  return { asset, amount, typeRaw, note };
}

function parseRowPositional(values: string[]): ParsedRow {
  const tokenRaw = values[1] ?? '';
  const parsed = parseTokenField(tokenRaw);
  return {
    asset: parsed.asset,
    amount: parseNum(values[4] ?? '') ?? 0,
    typeRaw: (values[2] ?? '').trim(),
    note: (values[8] ?? values[7] ?? '').trim() || undefined,
  };
}

function parseSnapshotRow(
  values: string[],
  fields: (CmcColumn | null)[],
): { asset: string; amount: number; note?: string } {
  let asset = '';
  let amount = 0;
  let note: string | undefined;
  let symbolFromColumn = '';
  let tokenFromColumn = '';

  fields.forEach((field, idx) => {
    const raw = values[idx] ?? '';
    if (!raw.trim() || !field) return;
    switch (field) {
      case 'symbol':
        symbolFromColumn = raw.trim().toUpperCase();
        break;
      case 'token': {
        tokenFromColumn = raw.trim();
        break;
      }
      case 'amount':
      case 'balance':
        amount = parseNum(raw) ?? 0;
        break;
      case 'note':
        note = raw.trim();
        break;
    }
  });

  asset = symbolFromColumn || tokenFromColumn;
  return { asset, amount, note };
}

export function parseCmcPortfolioCsv(
  text: string,
  options: CmcPortfolioImportOptions = {},
): CmcPortfolioImportResult {
  const errors: string[] = [];
  let skipped = 0;
  const storageLabel = extractExchangeFromFileName(options.fileName ?? '');

  const records = splitCsvRecords(text.replace(/^\uFEFF/, ''));
  if (records.length < 2) {
    return {
      holdings: [],
      errors: ['Файл пуст или содержит только заголовок'],
      skipped: 0,
      format: 'unknown',
    };
  }

  const headerIdx = findHeaderRowIndex(records);
  const sep = detectSeparator(records[headerIdx]);
  const headers = parseCsvLine(records[headerIdx], sep);
  const fields = headers.map((h) => mapHeader(h));
  const usePositional = looksLikeCmcTransactionHeader(headers);

  if (!fields.some(Boolean) && !usePositional) {
    return {
      holdings: [],
      errors: [
        'Не распознаны колонки CoinMarketCap. Ожидается экспорт транзакций (Date, Token, Type, Amount) или список активов (Symbol, Quantity).',
        `Найденные колонки: ${headers.join(', ')}`,
      ],
      skipped: 0,
      detectedHeaders: headers,
      format: 'unknown',
    };
  }

  if (isSnapshotExport(fields)) {
    const isOverview = isPortfolioOverviewHeader(headers);
    const holdings: CryptoHolding[] = [];
    for (let i = headerIdx + 1; i < records.length; i++) {
      const values = parseCsvLine(records[i], sep);
      if (values.every((v) => !v.trim())) continue;

      const { asset, amount, note } = parseSnapshotRow(values, fields);
      const holding = holdingFromParts(asset, amount, { note, storageLabel });
      if (holding) holdings.push(holding);
      else {
        skipped++;
        errors.push(`Строка ${i + 1}: не удалось импортировать запись`);
      }
    }

    if (holdings.length === 0) {
      errors.push(
        'Не найдено активов с ненулевым количеством. Проверьте колонки Name/Symbol и Amount.',
      );
    }

    return {
      holdings,
      errors,
      skipped,
      detectedHeaders: headers,
      format: isOverview ? 'overview' : 'snapshot',
      storageLabel,
    };
  }

  if (!isTransactionExport(fields) && !usePositional) {
    return {
      holdings: [],
      errors: [
        'Формат CoinMarketCap не распознан. Нужны колонки Token, Type, Amount или Symbol, Quantity.',
        `Найденные колонки: ${headers.join(', ')}`,
      ],
      skipped: 0,
      detectedHeaders: headers,
      format: 'unknown',
    };
  }

  const balances = new Map<string, { amount: number; note?: string }>();
  let processedRows = 0;

  for (let i = headerIdx + 1; i < records.length; i++) {
    const values = parseCsvLine(records[i], sep);
    if (values.every((v) => !v.trim())) continue;

    let parsed = parseRowFromMapping(values, fields);
    if ((!parsed.asset || parsed.amount <= 0 || !parsed.typeRaw) && usePositional) {
      parsed = parseRowPositional(values);
    }

    const txType = parseTransactionType(parsed.typeRaw);
    if (!parsed.asset || !txType || parsed.amount <= 0) {
      skipped++;
      if (parsed.typeRaw && !txType) {
        errors.push(`Строка ${i + 1}: неизвестный тип «${parsed.typeRaw}»`);
      }
      continue;
    }

    processedRows++;
    const entry = balances.get(parsed.asset) ?? { amount: 0, note: parsed.note };
    if (txType === 'buy' || txType === 'transfer_in') {
      entry.amount += parsed.amount;
    } else {
      entry.amount -= parsed.amount;
    }
    if (parsed.note && !entry.note) entry.note = parsed.note;
    balances.set(parsed.asset, entry);
  }

  const holdings: CryptoHolding[] = [];
  for (const [asset, entry] of balances) {
    const rounded = Math.round(entry.amount * 1e8) / 1e8;
    if (rounded <= 0) continue;
    const holding = holdingFromParts(asset, rounded, { note: entry.note, storageLabel });
    if (holding) holdings.push(holding);
    else skipped++;
  }

  if (holdings.length === 0) {
    if (processedRows === 0) {
      errors.push(
        'Не удалось прочитать ни одной транзакции. Проверьте типы (Buy/Sell/Transfer In/Out) и колонку Amount.',
      );
    } else {
      errors.push(
        'После обработки транзакций не осталось активных позиций (возможно, все продано или сумма покупок и продаж равна нулю).',
      );
    }
  }

  return {
    holdings,
    errors,
    skipped,
    detectedHeaders: headers,
    format: 'transactions',
    storageLabel,
  };
}

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function formatCmcDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function holdingsToCmcCsv(holdings: CryptoHolding[]): string {
  const header =
    'Date (UTC+0:00),Token,Type,Price (USD),Amount,Total value (USD),Fee,Fee Currency,Notes';
  const rows = holdings.map((h) => {
    const token = h.asset;
    const note = [h.storageLabel, h.note].filter(Boolean).join(' · ');
    return [
      formatCmcDate(),
      escapeCsv(token),
      'buy',
      '',
      String(h.amount),
      '',
      '--',
      '',
      escapeCsv(note),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function downloadCmcPortfolioCsv(holdings: CryptoHolding[]): void {
  if (holdings.length === 0) return;
  const blob = new Blob([holdingsToCmcCsv(holdings)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'portfolio-coinmarketcap.csv';
  a.click();
  URL.revokeObjectURL(url);
}
