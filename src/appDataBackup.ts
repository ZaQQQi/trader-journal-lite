import { migrateTrade, type Trade } from '@/types';
import { DEFAULT_JOURNAL_CHARTS, type JournalChartSettings } from '@/preferencesStorage';
import {
  loadJournalChartsLocal,
  normalizeJournalChartSettings,
  notifyAppDataRestored,
  stageVaultChartSettings,
} from '@/journalChartsStorage';
import {
  loadMultiChartsLocal,
  loadProfileMultiChartSettings,
  normalizeMultiChartSettings,
  stageVaultMultiChartSettings,
  type MultiChartSettings,
} from '@/multiChartsStorage';
import { loadProfileChartSettings } from '@/profileChartStore';
import { parseHolding, normalizeHolding, type CryptoHolding } from '@/portfolioTypes';
import { parseSpotPurchase, normalizeSpotPurchase, type SpotPurchase } from '@/spotTypes';
import { parseWhiteBirdEntry, type WhiteBirdEntry } from '@/whiteBirdTypes';
import { WHITEBIRD_STORAGE_KEY } from '@/whiteBirdStorage';
import { STORAGE_KEY } from '@/storage';
import { HOLDINGS_STORAGE_KEY } from '@/holdingsStorage';
import { SPOT_PURCHASES_STORAGE_KEY } from '@/spotStorage';
import { HYPERLIQUID_WALLET_KEY } from '@/hyperliquidSync';
import {
  HYPERLIQUID_SYNC_WALLETS_KEY,
  loadHyperliquidSyncWallets,
  saveHyperliquidSyncWallets,
  type HyperliquidSyncWallet,
} from '@/hyperliquidSyncWallets';
import {
  HYPERLIQUID_SAVED_WALLETS_KEY,
  HYPERLIQUID_WATCH_WALLET_KEY,
  type SavedHyperWallet,
} from '@/useHyperWalletWatch';
import {
  ASTER_CREDENTIALS_KEY,
  loadAsterCredentials,
  saveAsterCredentials,
  type StoredAsterCredentials,
} from '@/asterSync';
import { clearSessionAsterCredentials } from '@/asterCredentialsSession';
import { enableProfileProtectedMode } from '@/profileProtectedMode';
import {
  AAVE_MARKET_KEY,
  AAVE_SAVED_WALLETS_KEY,
  AAVE_WATCH_WALLET_KEY,
  loadSavedAaveWallets,
  type SavedAaveWallet,
} from '@/useAaveWalletWatch';
import { normalizeAaveMarketId, type AaveMarketId } from '@/aaveMarkets';
import { SAVED_STORAGE_LOCATIONS_KEY, type SavedStorageLocation } from '@/useSavedStorageLocations';
import { MY_WALLETS_STORAGE_KEY, loadMyWalletsLocal, parseMyWalletsRaw } from '@/myWalletStorage';
import { type MyWalletEntry } from '@/myWalletTypes';
import {
  loadNotepadDocumentLocal,
  parseNotepadEntries,
  parseNotepadSections,
  persistNotepad,
  NOTEPAD_STORAGE_KEY,
  type NotepadEntry,
  type NotepadSection,
} from '@/notepadStorage';

export const APP_DATA_SCHEMA = 1;
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
/** When export includes trade image blobs (optional «с вложениями»). */
export const MAX_BACKUP_BYTES_WITH_ATTACHMENTS = 120 * 1024 * 1024;

export type TradeAttachmentBackupBlob = {
  mime: string;
  name: string;
  dataBase64: string;
  thumbBase64?: string;
  w?: number;
  h?: number;
};

export type AppDataBackup = {
  schema: number;
  exportedAt: string;
  trades: Trade[];
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  whiteBirdEntries: WhiteBirdEntry[];
  hyperliquidWallet: string;
  hyperliquidSyncWallets: HyperliquidSyncWallet[];
  hyperliquidWatchWallet: string;
  hyperliquidSavedWallets: SavedHyperWallet[];
  aaveWatchWallet: string;
  aaveMarketId: AaveMarketId;
  aaveSavedWallets: SavedAaveWallet[];
  asterCredentials: StoredAsterCredentials;
  savedStorageLocations: SavedStorageLocation[];
  myWallets: MyWalletEntry[];
  notepadEntries?: NotepadEntry[];
  notepadSections?: NotepadSection[];
  journalCharts?: JournalChartSettings;
  multiCharts?: MultiChartSettings;
  /** Optional image payloads for trade attachments (disk files under trade-attachments/). */
  tradeAttachments?: Record<string, TradeAttachmentBackupBlob>;
  integrity?: string;
};

export type StorageLocationInfo = {
  id: string;
  label: string;
  path: string;
  description: string;
};

export const FILE_STORAGE_LOCATIONS: StorageLocationInfo[] = [
  {
    id: 'trades-file',
    label: 'Журнал сделок',
    path: 'data/trades.json',
    description: 'Копия всех сделок на диске (только без активного профиля)',
  },
  {
    id: 'holdings-file',
    label: 'Портфель',
    path: 'data/holdings.json',
    description: 'Крипта, места хранения и заметки (только без активного профиля)',
  },
  {
    id: 'spot-file',
    label: 'Spot торговля',
    path: 'data/spot-purchases.json',
    description: 'Spot-покупки (только без активного профиля)',
  },
  {
    id: 'whitebird-file',
    label: 'WhiteBird',
    path: 'data/whitebird-entries.json',
    description: 'Операции WhiteBird (только без активного профиля)',
  },
  {
    id: 'trade-attachments',
    label: 'Вложения сделок',
    path: 'data/trade-attachments/',
    description: 'Скриншоты и картинки к сделкам (Desktop: app-data/trade-attachments/)',
  },
];

export const BROWSER_STORAGE_KEYS: StorageLocationInfo[] = [
  {
    id: 'trades-ls',
    label: 'Журнал',
    path: STORAGE_KEY,
    description: 'Сделки в localStorage браузера',
  },
  {
    id: 'holdings-ls',
    label: 'Портфель',
    path: HOLDINGS_STORAGE_KEY,
    description: 'Портфель в localStorage',
  },
  {
    id: 'spot-ls',
    label: 'Spot торговля',
    path: SPOT_PURCHASES_STORAGE_KEY,
    description: 'Spot-покупки в localStorage',
  },
  {
    id: 'my-wallets-ls',
    label: 'My Wallet',
    path: MY_WALLETS_STORAGE_KEY,
    description: 'Личные кошельки для Spot и учёта сделок',
  },
  {
    id: 'notepad-ls',
    label: 'Блокнот',
    path: NOTEPAD_STORAGE_KEY,
    description: 'Заметки, вложения и PDF в localStorage',
  },
  {
    id: 'whitebird-ls',
    label: 'WhiteBird',
    path: WHITEBIRD_STORAGE_KEY,
    description: 'Операции WhiteBird в localStorage',
  },
  {
    id: 'hl-sync',
    label: 'Hyperliquid синк',
    path: HYPERLIQUID_WALLET_KEY,
    description: 'Адрес кошелька для импорта сделок HL',
  },
  {
    id: 'hl-sync-list',
    label: 'Hyperliquid кошельки синка',
    path: HYPERLIQUID_SYNC_WALLETS_KEY,
    description: 'Список кошельков для импорта сделок HL',
  },
  {
    id: 'hl-watch',
    label: 'Hyper слежение',
    path: HYPERLIQUID_WATCH_WALLET_KEY,
    description: 'Активный кошелёк для мониторинга позиций',
  },
  {
    id: 'hl-saved',
    label: 'Сохранённые HL-кошельки',
    path: HYPERLIQUID_SAVED_WALLETS_KEY,
    description: 'Список имён и адресов кошельков',
  },
  {
    id: 'aave-watch',
    label: 'AAVE слежение',
    path: AAVE_WATCH_WALLET_KEY,
    description: 'Активный кошелёк для мониторинга AAVE',
  },
  {
    id: 'aave-saved',
    label: 'Сохранённые AAVE-кошельки',
    path: AAVE_SAVED_WALLETS_KEY,
    description: 'Список имён и адресов для Landing Маркеты',
  },
  {
    id: 'aave-market',
    label: 'Сеть AAVE',
    path: AAVE_MARKET_KEY,
    description: 'Ethereum / Arbitrum / Base',
  },
  {
    id: 'aster',
    label: 'Aster API',
    path: ASTER_CREDENTIALS_KEY,
    description: 'User, signer и приватный ключ — только в зашифрованном vault (сессия)',
  },
  {
    id: 'storage-locs',
    label: 'Места хранения',
    path: SAVED_STORAGE_LOCATIONS_KEY,
    description: 'Сохранённые биржи и кошельки для автозаполнения',
  },
];

export const CHROME_PROFILE_HINT = '%LOCALAPPDATA%\\TraderJournal\\ChromeProfile';

function parseTrades(raw: unknown): Trade[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Partial<Trade> & { id: string } =>
        !!item && typeof item === 'object' && typeof (item as Trade).id === 'string',
    )
    .map((item) => migrateTrade(item));
}

function parseHoldings(raw: unknown): CryptoHolding[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseHolding)
    .filter((h): h is CryptoHolding => h != null)
    .map(normalizeHolding);
}

function parseSpotPurchases(raw: unknown): SpotPurchase[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseSpotPurchase)
    .filter((p): p is SpotPurchase => p != null)
    .map(normalizeSpotPurchase);
}

function parseWhiteBirdEntries(raw: unknown): WhiteBirdEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseWhiteBirdEntry).filter((entry): entry is WhiteBirdEntry => entry != null);
}

function parseSavedAaveWallets(raw: unknown): SavedAaveWallet[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is SavedAaveWallet =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.address === 'string',
  );
}

function parseSavedWallets(raw: unknown): SavedHyperWallet[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is SavedHyperWallet =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.address === 'string',
  );
}

function parseHyperliquidSyncWallets(raw: unknown): HyperliquidSyncWallet[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is HyperliquidSyncWallet =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.address === 'string',
  );
}

function parseAsterCredentials(raw: unknown): StoredAsterCredentials {
  if (!raw || typeof raw !== 'object') {
    return { user: '', signer: '', privateKey: '' };
  }
  const creds = raw as StoredAsterCredentials;
  return {
    user: creds.user ?? '',
    signer: creds.signer ?? '',
    privateKey: creds.privateKey ?? '',
  };
}

function parseSavedStorageLocations(raw: unknown): SavedStorageLocation[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is SavedStorageLocation =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.label === 'string' &&
      typeof item.storageType === 'string',
  );
}

export function buildAppDataBackup(
  trades: Trade[],
  holdings: CryptoHolding[],
  spotPurchases: SpotPurchase[] = [],
  whiteBirdEntries: WhiteBirdEntry[] = [],
  myWallets: MyWalletEntry[] = loadMyWalletsLocal(),
): AppDataBackup {
  let hyperliquidWallet = '';
  let hyperliquidSyncWallets: HyperliquidSyncWallet[] = [];
  let hyperliquidWatchWallet = '';
  let hyperliquidSavedWallets: SavedHyperWallet[] = [];
  let aaveWatchWallet = '';
  let aaveMarketId: AaveMarketId = 'ethereum';
  let aaveSavedWallets: SavedAaveWallet[] = [];
  let asterCredentials: StoredAsterCredentials = { user: '', signer: '', privateKey: '' };
  let savedStorageLocations: SavedStorageLocation[] = [];

  try {
    hyperliquidWallet = localStorage.getItem(HYPERLIQUID_WALLET_KEY) ?? '';
    hyperliquidSyncWallets = loadHyperliquidSyncWallets();
    hyperliquidWatchWallet = localStorage.getItem(HYPERLIQUID_WATCH_WALLET_KEY) ?? '';
    hyperliquidSavedWallets = parseSavedWallets(
      JSON.parse(localStorage.getItem(HYPERLIQUID_SAVED_WALLETS_KEY) ?? '[]'),
    );
    aaveWatchWallet = localStorage.getItem(AAVE_WATCH_WALLET_KEY) ?? '';
    aaveMarketId = normalizeAaveMarketId(localStorage.getItem(AAVE_MARKET_KEY));
    aaveSavedWallets = loadSavedAaveWallets();
    asterCredentials = parseAsterCredentials(loadAsterCredentials());
    // Never put private keys into portable JSON backups.
    asterCredentials = {
      user: asterCredentials.user,
      signer: asterCredentials.signer,
      privateKey: '',
    };
    savedStorageLocations = parseSavedStorageLocations(
      JSON.parse(localStorage.getItem(SAVED_STORAGE_LOCATIONS_KEY) ?? '[]'),
    );
  } catch {
    /* keep defaults */
  }

  return {
    schema: APP_DATA_SCHEMA,
    exportedAt: new Date().toISOString(),
    trades,
    holdings,
    spotPurchases,
    whiteBirdEntries,
    hyperliquidWallet,
    hyperliquidSyncWallets,
    hyperliquidWatchWallet,
    hyperliquidSavedWallets,
    aaveWatchWallet,
    aaveMarketId,
    aaveSavedWallets,
    asterCredentials,
    savedStorageLocations,
    myWallets,
    notepadEntries: loadNotepadDocumentLocal().entries,
    notepadSections: loadNotepadDocumentLocal().sections,
    journalCharts: normalizeJournalChartSettings(
      loadProfileChartSettings() ?? loadJournalChartsLocal(),
    ),
    multiCharts: normalizeMultiChartSettings(
      loadProfileMultiChartSettings() ?? loadMultiChartsLocal(),
    ),
  };
}

function parseTradeAttachments(
  raw: unknown,
): Record<string, TradeAttachmentBackupBlob> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, TradeAttachmentBackupBlob> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) continue;
    if (!value || typeof value !== 'object') continue;
    const item = value as Partial<TradeAttachmentBackupBlob>;
    if (typeof item.dataBase64 !== 'string' || !item.dataBase64) continue;
    out[id] = {
      mime: typeof item.mime === 'string' ? item.mime : 'image/png',
      name: typeof item.name === 'string' ? item.name : `${id}.bin`,
      dataBase64: item.dataBase64,
      thumbBase64: typeof item.thumbBase64 === 'string' ? item.thumbBase64 : undefined,
      w: typeof item.w === 'number' ? item.w : undefined,
      h: typeof item.h === 'number' ? item.h : undefined,
    };
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseAppDataBackup(
  raw: string,
): { backup: AppDataBackup; error?: undefined } | { backup?: undefined; error: string } {
  const hasAttachmentsHint =
    raw.includes('"tradeAttachments"') || raw.includes('"attachments"');
  const maxBytes = hasAttachmentsHint ? MAX_BACKUP_BYTES_WITH_ATTACHMENTS : MAX_BACKUP_BYTES;
  if (raw.length > maxBytes) {
    return { error: 'Файл резервной копии слишком большой' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: 'Файл не является корректным JSON' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { error: 'Неверный формат резервной копии' };
  }

  const data = parsed as Partial<AppDataBackup>;
  if (data.schema != null && data.schema !== APP_DATA_SCHEMA) {
    return { error: `Неподдерживаемая версия резервной копии: ${data.schema}` };
  }

  return {
    backup: {
      schema: APP_DATA_SCHEMA,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
      trades: parseTrades(data.trades),
      holdings: parseHoldings(data.holdings),
      spotPurchases: parseSpotPurchases(data.spotPurchases),
      whiteBirdEntries: parseWhiteBirdEntries(data.whiteBirdEntries),
      hyperliquidWallet: typeof data.hyperliquidWallet === 'string' ? data.hyperliquidWallet : '',
      hyperliquidSyncWallets: parseHyperliquidSyncWallets(data.hyperliquidSyncWallets),
      hyperliquidWatchWallet:
        typeof data.hyperliquidWatchWallet === 'string' ? data.hyperliquidWatchWallet : '',
      hyperliquidSavedWallets: parseSavedWallets(data.hyperliquidSavedWallets),
      aaveWatchWallet: typeof data.aaveWatchWallet === 'string' ? data.aaveWatchWallet : '',
      aaveMarketId: normalizeAaveMarketId(data.aaveMarketId ?? null),
      aaveSavedWallets: parseSavedAaveWallets(data.aaveSavedWallets),
      asterCredentials: parseAsterCredentials(data.asterCredentials),
      savedStorageLocations: parseSavedStorageLocations(data.savedStorageLocations),
      myWallets: parseMyWalletsRaw(data.myWallets),
      notepadEntries:
        data.notepadEntries !== undefined
          ? parseNotepadEntries(data.notepadEntries)
          : undefined,
      notepadSections:
        data.notepadSections !== undefined
          ? parseNotepadSections(data.notepadSections)
          : undefined,
      journalCharts: normalizeJournalChartSettings(data.journalCharts ?? loadJournalChartsLocal()),
      multiCharts: normalizeMultiChartSettings(data.multiCharts ?? loadMultiChartsLocal()),
      tradeAttachments: parseTradeAttachments(data.tradeAttachments),
      integrity: typeof data.integrity === 'string' ? data.integrity : undefined,
    },
  };
}

function safeSetLocalStorage(key: string, value: string): string | null {
  try {
    localStorage.setItem(key, value);
    return null;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'storage error';
    return `${key}: ${message}`;
  }
}

export function applyAppDataBackup(backup: AppDataBackup): {
  trades: Trade[];
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  whiteBirdEntries: WhiteBirdEntry[];
  errors: string[];
} {
  const errors: string[] = [];
  const track = (error: string | null) => {
    if (error) errors.push(error);
  };

  // Vault JSON from decryptVault is trusted for trades but older profiles may
  // store null for optional blobs (asterCredentials, wallets). Normalize before
  // touching localStorage so unlock never throws mid-restore (black screen).
  const hyperliquidWallet =
    typeof backup.hyperliquidWallet === 'string' ? backup.hyperliquidWallet : '';
  const hyperliquidWatchWallet =
    typeof backup.hyperliquidWatchWallet === 'string' ? backup.hyperliquidWatchWallet : '';
  const aaveWatchWallet =
    typeof backup.aaveWatchWallet === 'string' ? backup.aaveWatchWallet : '';
  const aaveMarketId = normalizeAaveMarketId(backup.aaveMarketId ?? null);
  const asterCredentials = parseAsterCredentials(backup.asterCredentials);
  const hyperliquidSyncWallets = parseHyperliquidSyncWallets(backup.hyperliquidSyncWallets);
  const hyperliquidSavedWallets = parseSavedWallets(backup.hyperliquidSavedWallets);
  const aaveSavedWallets = parseSavedAaveWallets(backup.aaveSavedWallets);
  const savedStorageLocations = parseSavedStorageLocations(backup.savedStorageLocations);
  const myWallets = Array.isArray(backup.myWallets) ? backup.myWallets : [];

  track(safeSetLocalStorage(STORAGE_KEY, JSON.stringify(backup.trades ?? [])));
  track(safeSetLocalStorage(HOLDINGS_STORAGE_KEY, JSON.stringify(backup.holdings ?? [])));
  track(
    safeSetLocalStorage(SPOT_PURCHASES_STORAGE_KEY, JSON.stringify(backup.spotPurchases ?? [])),
  );
  track(safeSetLocalStorage(WHITEBIRD_STORAGE_KEY, JSON.stringify(backup.whiteBirdEntries ?? [])));
  track(safeSetLocalStorage(HYPERLIQUID_WALLET_KEY, hyperliquidWallet.trim().toLowerCase()));
  saveHyperliquidSyncWallets(hyperliquidSyncWallets);
  track(
    safeSetLocalStorage(HYPERLIQUID_WATCH_WALLET_KEY, hyperliquidWatchWallet.trim().toLowerCase()),
  );
  track(
    safeSetLocalStorage(HYPERLIQUID_SAVED_WALLETS_KEY, JSON.stringify(hyperliquidSavedWallets)),
  );
  track(safeSetLocalStorage(AAVE_WATCH_WALLET_KEY, aaveWatchWallet.trim().toLowerCase()));
  track(safeSetLocalStorage(AAVE_MARKET_KEY, aaveMarketId));
  track(safeSetLocalStorage(AAVE_SAVED_WALLETS_KEY, JSON.stringify(aaveSavedWallets)));
  saveAsterCredentials(asterCredentials);
  track(
    safeSetLocalStorage(SAVED_STORAGE_LOCATIONS_KEY, JSON.stringify(savedStorageLocations)),
  );
  track(safeSetLocalStorage(MY_WALLETS_STORAGE_KEY, JSON.stringify(myWallets)));
  if (backup.notepadEntries !== undefined) {
    const current = loadNotepadDocumentLocal();
    void persistNotepad({
      sections:
        backup.notepadSections !== undefined
          ? parseNotepadSections(backup.notepadSections)
          : current.sections,
      entries: parseNotepadEntries(backup.notepadEntries),
    });
  }
  stageVaultChartSettings(backup.journalCharts);
  stageVaultMultiChartSettings(backup.multiCharts);
  if (backup.tradeAttachments && Object.keys(backup.tradeAttachments).length > 0) {
    void import('@/tradeAttachmentBackup').then(({ restoreTradeAttachmentBlobs }) =>
      restoreTradeAttachmentBlobs(backup.tradeAttachments),
    );
  }
  enableProfileProtectedMode();
  notifyAppDataRestored();

  return {
    trades: backup.trades,
    holdings: backup.holdings,
    spotPurchases: backup.spotPurchases ?? [],
    whiteBirdEntries: backup.whiteBirdEntries ?? [],
    errors,
  };
}

export function downloadAppDataBackup(backup: AppDataBackup): void {
  const stamp = backup.exportedAt.slice(0, 10);
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `trader-journal-backup-${stamp}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function summarizeBackup(backup: AppDataBackup): {
  trades: number;
  holdings: number;
  spotPurchases: number;
  whiteBirdEntries: number;
  notepadEntries: number;
  hyperWallets: number;
  aaveWallets: number;
  hasAster: boolean;
  storageLocations: number;
  tradeAttachments: number;
} {
  return {
    trades: backup.trades.length,
    holdings: backup.holdings.length,
    spotPurchases: (backup.spotPurchases ?? []).length,
    whiteBirdEntries: (backup.whiteBirdEntries ?? []).length,
    notepadEntries: (backup.notepadEntries ?? []).length,
    hyperWallets: backup.hyperliquidSavedWallets.length,
    aaveWallets: backup.aaveSavedWallets?.length ?? 0,
    hasAster: Boolean(parseAsterCredentials(backup.asterCredentials).privateKey.trim()),
    storageLocations: backup.savedStorageLocations.length,
    tradeAttachments: backup.tradeAttachments ? Object.keys(backup.tradeAttachments).length : 0,
  };
}

export function loadAppDataFromLocalStorage(): AppDataBackup {
  return buildAppDataBackup([], []);
}

export function createEmptyAppDataBackup(): AppDataBackup {
  return {
    schema: APP_DATA_SCHEMA,
    exportedAt: new Date().toISOString(),
    trades: [],
    holdings: [],
    spotPurchases: [],
    whiteBirdEntries: [],
    hyperliquidWallet: '',
    hyperliquidSyncWallets: [],
    hyperliquidWatchWallet: '',
    hyperliquidSavedWallets: [],
    aaveWatchWallet: '',
    aaveMarketId: 'ethereum',
    aaveSavedWallets: [],
    asterCredentials: { user: '', signer: '', privateKey: '' },
    savedStorageLocations: [],
    myWallets: [],
    notepadEntries: [],
    journalCharts: { ...DEFAULT_JOURNAL_CHARTS },
    multiCharts: normalizeMultiChartSettings(null),
  };
}

const PLAINTEXT_KEYS = [
  STORAGE_KEY,
  HOLDINGS_STORAGE_KEY,
  SPOT_PURCHASES_STORAGE_KEY,
  WHITEBIRD_STORAGE_KEY,
  HYPERLIQUID_WALLET_KEY,
  HYPERLIQUID_SYNC_WALLETS_KEY,
  HYPERLIQUID_WATCH_WALLET_KEY,
  HYPERLIQUID_SAVED_WALLETS_KEY,
  AAVE_WATCH_WALLET_KEY,
  AAVE_SAVED_WALLETS_KEY,
  AAVE_MARKET_KEY,
  SAVED_STORAGE_LOCATIONS_KEY,
  MY_WALLETS_STORAGE_KEY,
  'trade-journal:crypto-prices:v1',
  'trade-journal:coingecko-ids:v1',
];

export function clearPlaintextAppStorage(): void {
  for (const key of PLAINTEXT_KEYS) {
    localStorage.removeItem(key);
  }
  localStorage.removeItem(ASTER_CREDENTIALS_KEY);
  clearSessionAsterCredentials();
}
