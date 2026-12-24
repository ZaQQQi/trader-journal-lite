import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchEconomicCalendar } from './economicCalendarFetch.ts';
import { fetchEarningsCalendar } from './earningsCalendar.ts';
import { fetchCoinGeckoPrices, fetchCoinGeckoSearch } from './cryptoQuotes.ts';
import { fetchStockQuotes } from './stockQuotes.ts';
import { fetchYahooHourlyCandles } from './extendedCandles.ts';
import { fetchDerivativesAnalysisSnapshot } from './derivativesAnalysis.ts';
import { fetchBitcoinWalletSnapshot } from './bitcoinWallet.ts';
import { fetchEvmWalletBalances } from './evmWalletBalances.ts';
import { fetchEvmWalletActivity } from './evmWalletActivity.ts';
import { fetchOnchainBalances } from './onchainBalances.ts';
import {
  getOnchainRpcStatus,
  saveOnchainRpcOverrides,
  type OnchainRpcConfig,
} from './onchainRpcConfig.ts';
import { isEvmOnChainChain } from '../src/evmChains.ts';
import { fetchAsterTapiBalance } from './asterPublicBalance.ts';
import { forwardAsterFapi, logAsterFapiResult } from './asterFapiProxy.ts';
import { forwardAsterTapi } from './asterTapiProxy.ts';
import { forwardHyperliquidInfo } from './hyperliquidProxy.ts';
import { handleJsonStorageRequest } from './jsonStorageHandler.ts';
import {
  JSON_STORE_ROUTES,
  apiPathMatches,
  requestPathname,
} from './localApiPaths.ts';
import {
  authorizeBootstrapRequest,
  authorizeMutatingRequest,
  ensureApiToken,
  enforceRequestGuards,
  isLocalhostAddress,
  rejectUnauthorized,
  wipeLocalDataFiles,
} from './localApiSecurity.ts';
import {
  saveAutoBackupFile,
  saveExportBackupFile,
  listAutoBackupFiles,
  readAutoBackupFile,
} from './autoBackup.ts';
import {
  readAssistantExportStatus,
  writeAssistantExportFiles,
} from './assistantExport.ts';
import {
  listEmergencyBackupFiles,
  readEmergencyBackupFile,
  readEmergencyBackupManifest,
  restoreEmergencyBackupArchive,
  saveEmergencyBackupZip,
} from './emergencyBackup.ts';
import {
  isProfileVaultEnvelope,
  readProfileVaultFromDisk,
  writeProfileVaultToDisk,
} from './profileVaultDisk.ts';
import { getDesktopSyncStatus, runDesktopSyncFromApi } from './desktopVendorSync.ts';
import {
  readBackupPathsStatus,
  saveBackupPathsConfig,
} from './backupPathsConfig.ts';
import { parseJsonBody, readLimitedRequestBody, sendBadRequest } from './readRequestBody.ts';
import { handleNotepadFilesRequest } from './notepadFiles.ts';
import { handleTradeAttachmentsRequest } from './tradeAttachments.ts';
import {
  deliverJournalDigest,
  ensureJournalDigestScheduler,
  loadJournalDigestConfig,
  sendJournalDigestTest,
} from './journalTelegramDigest.ts';
import {
  previewJournalTradesExportLivePositions,
  sendJournalTradesExportTest,
} from './journalTradesExport.ts';
import { writeJournalDigestLiveCache } from './journalDigestLiveCache.ts';
import { migrateDigestTradeForCache } from './journalDigestLiveCacheParse.ts';
import { writeJournalWalletLabels } from './journalWalletLabelsDisk.ts';
import { sendWhaleTelegramSummaryNow, sendWhaleTelegramTest } from './whaleTelegramEngine.ts';
import {
  ensurePriceAlertScheduler,
  findTelegramBotById,
  testTelegramBotDelivery,
} from './priceAlertsEngine.ts';
import { ensurePortfolioRiskScheduler } from './portfolioRiskEngine.ts';
import { writePortfolioRiskTelemetry } from './portfolioRiskLive.ts';
import { parsePortfolioRiskTelemetry } from '../src/portfolioRisk/portfolioRiskTypes.ts';
import { sendTelegramMessage } from './telegramBot.ts';
import { readTelegramBotsFromDiskNoMigrate } from './telegramBotsDisk.ts';
import { fetchPriceAlertQuoteUsd, fetchPriceAlertQuotesBatch } from './priceAlertQuotes.ts';
import type { PriceAlertAssetClass } from '../src/priceAlertTypes.ts';
import {
  clearAsterCredentialsOnDisk,
  loadAsterCredentialsFromDisk,
  saveAsterCredentialsToDisk,
} from './asterCredentialsDisk.ts';

if (process.env.npm_lifecycle_event !== 'build') {
  ensurePriceAlertScheduler();
  ensureJournalDigestScheduler();
  ensurePortfolioRiskScheduler();
}

export function handleLocalApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  if (!enforceRequestGuards(req, res)) return;

  if (handleNotepadFilesRequest(req, res)) return;
  if (handleTradeAttachmentsRequest(req, res)) return;

  for (const route of JSON_STORE_ROUTES) {
    if (handleJsonStorageRequest(req, res, route)) return;
  }

  const pathOnly = requestPathname(req.url);

  if (pathOnly === '/api/client-token' && req.method === 'POST') {
    if (!authorizeBootstrapRequest(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ token: ensureApiToken() }));
    return;
  }

  if (pathOnly === '/api/wipe-local-data' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    wipeLocalDataFiles();
    res.statusCode = 204;
    res.end();
    return;
  }

  if (pathOnly === '/api/assistant-export' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(readAssistantExportStatus()));
    return;
  }

  if (pathOnly === '/api/assistant-export' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;
      try {
        const parsed = parseJsonBody(result.body) as {
          open?: unknown;
          closed?: unknown;
        } | null;
        if (!parsed || typeof parsed !== 'object' || parsed.open == null || parsed.closed == null) {
          sendBadRequest(res, 'Expected { open, closed }');
          return;
        }
        const written = writeAssistantExportFiles({ open: parsed.open, closed: parsed.closed });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(written));
      } catch (err) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Failed to write assistant export',
          }),
        );
      }
    });
    return;
  }

  if (pathOnly === '/api/desktop-sync/status' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    void getDesktopSyncStatus().then((status) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(status));
    });
    return;
  }

  if (pathOnly === '/api/desktop-sync' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void runDesktopSyncFromApi().then((result) => {
      res.statusCode = result.ok ? 200 : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(result));
    });
    return;
  }

  if (pathOnly === '/api/backup-paths' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(readBackupPathsStatus()));
    return;
  }

  if (pathOnly === '/api/backup-paths' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;

      try {
        const parsed = parseJsonBody(result.body) as {
          autoBackupDir?: string;
          emergencyBackupDir?: string;
        } | null;
        if (!parsed || typeof parsed !== 'object') {
          sendBadRequest(res, 'Invalid payload');
          return;
        }
        const saved = saveBackupPathsConfig(parsed);
        if (!saved.ok) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: saved.error }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(saved.status));
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Failed to save backup paths' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/profile-vault' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const { envelope, source } = readProfileVaultFromDisk();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ...envelope, _source: source }));
    return;
  }

  if (pathOnly === '/api/profile-vault' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;
      try {
        const parsed = parseJsonBody(result.body);
        if (!isProfileVaultEnvelope(parsed)) {
          sendBadRequest(res, 'Invalid profile vault envelope');
          return;
        }
        writeProfileVaultToDisk(parsed);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: true, updatedAt: parsed.updatedAt }));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Failed to write profile vault',
          }),
        );
      }
    });
    return;
  }

  if (pathOnly === '/api/auto-backup/list' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ files: listAutoBackupFiles() }));
    return;
  }

  if (pathOnly === '/api/auto-backup/file' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const url = new URL(req.url ?? '', 'http://localhost');
    const filename = url.searchParams.get('filename') ?? '';
    const body = readAutoBackupFile(filename);
    if (body == null) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Backup not found' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(body);
    return;
  }

  if (pathOnly === '/api/auto-backup' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;

      try {
        const parsed = parseJsonBody(result.body) as {
          username?: string;
          backup?: string;
        } | null;
        if (!parsed || typeof parsed.backup !== 'string' || !parsed.backup.trim()) {
          sendBadRequest(res, 'Invalid backup payload');
          return;
        }
        const saved = saveAutoBackupFile(parsed.username ?? '', parsed.backup);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ filename: saved.filename, path: saved.path }));
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Failed to save backup' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/export-backup' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;

      try {
        const parsed = parseJsonBody(result.body) as { backup?: unknown } | null;
        if (!parsed || parsed.backup == null) {
          sendBadRequest(res, 'Invalid backup payload');
          return;
        }
        const jsonBody =
          typeof parsed.backup === 'string'
            ? parsed.backup
            : JSON.stringify(parsed.backup, null, 2);
        if (!jsonBody.trim()) {
          sendBadRequest(res, 'Invalid backup payload');
          return;
        }
        const saved = saveExportBackupFile(jsonBody);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ filename: saved.filename, path: saved.path }));
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Failed to save backup' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/emergency-backup/list' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ files: listEmergencyBackupFiles() }));
    return;
  }

  if (pathOnly === '/api/emergency-backup/file' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const url = new URL(req.url ?? '', 'http://localhost');
    const filename = url.searchParams.get('filename') ?? '';
    const body = readEmergencyBackupFile(filename);
    if (body == null) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Backup not found' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(body);
    return;
  }

  if (pathOnly === '/api/emergency-backup/preview' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const url = new URL(req.url ?? '', 'http://localhost');
    const filename = url.searchParams.get('filename') ?? '';
    const password = url.searchParams.get('password') ?? undefined;
    if (filename.endsWith('.tjbak') && !password) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ kind: 'encrypted', needsPassword: true }));
      return;
    }
    const manifest = readEmergencyBackupManifest(filename, password);
    if (manifest) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const kind = filename.endsWith('.tjbak') ? 'encrypted' : 'zip';
      res.end(JSON.stringify({ kind, manifest }));
      return;
    }
    const legacy = readEmergencyBackupFile(filename);
    if (legacy == null) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Backup not found' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ kind: 'json', appDataBackup: legacy }));
    return;
  }

  if (pathOnly === '/api/emergency-backup/restore' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then((result) => {
      if (!result.ok) return;

      try {
        const parsed = parseJsonBody(result.body) as {
          filename?: string;
          password?: string;
        } | null;
        const filename = parsed?.filename?.trim() ?? '';
        if (!filename) {
          sendBadRequest(res, 'filename required');
          return;
        }
        const restored = restoreEmergencyBackupArchive(filename, parsed?.password);
        if (!restored.ok) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: restored.error }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            manifest: restored.manifest,
            browserStorage: restored.browserStorage,
            notepadEntries: restored.notepadEntries,
            appDataBackupJson: restored.appDataBackupJson,
          }),
        );
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Failed to restore emergency archive' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/emergency-backup' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, {
      requireJsonContentType: true,
      maxBytes: 150 * 1024 * 1024,
    }).then((result) => {
      if (!result.ok) return;

      try {
        const parsed = parseJsonBody(result.body) as {
          username?: string;
          password?: string;
          backup?: string;
          appVersion?: string;
          browserStorage?: Record<string, string>;
          summary?: {
            trades: number;
            holdings: number;
            spotPurchases: number;
            whiteBirdEntries: number;
            notepadEntries?: number;
            browserStorageKeys: number;
          };
        } | null;
        if (!parsed || typeof parsed.backup !== 'string' || !parsed.backup.trim()) {
          sendBadRequest(res, 'Invalid backup payload');
          return;
        }
        if (!parsed.browserStorage || typeof parsed.browserStorage !== 'object') {
          sendBadRequest(res, 'browserStorage required');
          return;
        }
        if (!parsed.password || typeof parsed.password !== 'string' || !parsed.password.trim()) {
          sendBadRequest(res, 'password required for encrypted backup');
          return;
        }

        const saved = saveEmergencyBackupZip({
          username: parsed.username ?? '',
          password: parsed.password,
          appVersion: parsed.appVersion,
          browserStorage: parsed.browserStorage,
          appDataBackupJson: parsed.backup,
          summary: parsed.summary,
        });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            filename: saved.filename,
            path: saved.path,
            latestPath: saved.latestPath,
          }),
        );
      } catch (err) {
        const message =
          err instanceof Error && err.message ? err.message : 'Failed to save emergency backup';
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: message }));
      }
    });
    return;
  }

  if (req.url?.startsWith('/api/economic-calendar')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const force = url.searchParams.get('refresh') === '1';
        const result = await fetchEconomicCalendar(force);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(result));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'calendar fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ events: [], error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/earnings-calendar')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const symbols = (url.searchParams.get('symbols') ?? '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        const result = await fetchEarningsCalendar(symbols);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(result));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'earnings fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ events: [], error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/telegram-news')) {
    if (req.method !== 'GET') {
      next();
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ items: [], channels: [] }));
    return;
  }

  if (req.url?.startsWith('/api/evm-wallet-balances')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const address = url.searchParams.get('address')?.trim() ?? '';
        if (!address) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'address required' }));
          return;
        }

        const snapshot = await fetchEvmWalletBalances(address, undefined, {
          force: url.searchParams.get('refresh') === '1',
        });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'EVM wallet fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/evm-wallet-activity')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const address = url.searchParams.get('address')?.trim() ?? '';
        if (!address) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'address required' }));
          return;
        }
        const minUsdRaw = Number(url.searchParams.get('minUsd') ?? '100');
        const limitRaw = Number(url.searchParams.get('limit') ?? '40');
        const minUsd = Number.isFinite(minUsdRaw) ? Math.max(0, minUsdRaw) : 100;
        const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 40;
        const chainsParam = url.searchParams.get('chains')?.trim() ?? '';
        const chains = chainsParam
          ? chainsParam
              .split(',')
              .map((c) => c.trim())
              .filter(isEvmOnChainChain)
          : undefined;

        const snapshot = await fetchEvmWalletActivity(address, { minUsd, limit, chains });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'EVM activity fetch failed';
        res.statusCode = /Invalid EVM/i.test(msg) ? 400 : 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/bitcoin-wallet')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const address = url.searchParams.get('address')?.trim() ?? '';
        if (!address) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'address required' }));
          return;
        }

        const snapshot = await fetchBitcoinWalletSnapshot(address);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Bitcoin wallet fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (pathOnly === '/api/aster-credentials') {
    if (req.method === 'GET') {
      if (!authorizeMutatingRequest(req, res)) return;
      const creds = loadAsterCredentialsFromDisk();
      if (!creds) {
        console.log('[aster] credentials GET: miss');
        res.statusCode = 204;
        res.end();
        return;
      }
      console.log('[aster] credentials GET: hit');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(creds));
      return;
    }
    if (req.method === 'POST') {
      if (!authorizeMutatingRequest(req, res)) return;
      void readLimitedRequestBody(req, res, { requireJsonContentType: true, maxBytes: 8 * 1024 }).then(
        (result) => {
          if (!result.ok) return;
          const parsed = parseJsonBody(result.body) as {
            clear?: boolean;
            user?: string;
            signer?: string;
            privateKey?: string;
          } | null;
          if (!parsed || typeof parsed !== 'object') {
            console.warn('[aster] credentials POST: invalid JSON');
            sendBadRequest(res, 'Invalid JSON');
            return;
          }
          if (parsed.clear) {
            clearAsterCredentialsOnDisk();
            console.log('[aster] credentials POST: cleared');
            res.statusCode = 204;
            res.end();
            return;
          }
          const user = typeof parsed.user === 'string' ? parsed.user : '';
          const signer = typeof parsed.signer === 'string' ? parsed.signer : '';
          const privateKey = typeof parsed.privateKey === 'string' ? parsed.privateKey : '';
          if (!user || !signer || !privateKey) {
            console.warn('[aster] credentials POST: missing fields');
            sendBadRequest(res, 'user, signer, privateKey required');
            return;
          }
          saveAsterCredentialsToDisk({ user, signer, privateKey });
          // Path is under getProjectDataDir() (WEB: <repo>/data, Desktop: %LOCALAPPDATA%/TraderJournal/app-data).
          console.log('[aster] credentials POST: saved');
          res.statusCode = 204;
          res.end();
        },
      );
      return;
    }
  }


  if (apiPathMatches(req.url, '/api/hyperliquid/info')) {
    if (req.method !== 'POST') {
      next();
      return;
    }

    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { maxBytes: 64 * 1024 }).then(async (result) => {
      if (!result.ok) return;

      try {
        const upstream = await forwardHyperliquidInfo(result.body);
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(upstream.text);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Hyperliquid proxy failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    });
    return;
  }

  if (req.url?.startsWith('/api/aster/balance')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const address = url.searchParams.get('address')?.trim() ?? '';
        if (!address) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'address required' }));
          return;
        }

        const snapshot = await fetchAsterTapiBalance(address);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Aster balance fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/aster/fapi')) {
    if (req.method !== 'GET' && req.method !== 'POST') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const pathWithSearch = `${url.pathname.replace(/^\/api\/aster\/fapi/, '')}${url.search}`;
        const upstream = await forwardAsterFapi(pathWithSearch, {
          method: req.method === 'POST' ? 'POST' : 'GET',
        });
        logAsterFapiResult(pathWithSearch, upstream.status, upstream.text);
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(upstream.text);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Aster fapi proxy failed';
        console.warn('[aster] signed fapi proxy: error', msg.replace(/0x[a-fA-F0-9]{40,}/g, '0x…'));
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (apiPathMatches(req.url, '/api/aster/tapi')) {
    if (req.method !== 'POST') {
      next();
      return;
    }

    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { maxBytes: 64 * 1024 }).then(async (result) => {
      if (!result.ok) return;

      try {
        const upstream = await forwardAsterTapi(result.body);
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(upstream.text);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Aster tapi proxy failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    });
    return;
  }

  // P2-4: read-only on-chain balances (viem) + RPC settings. No signing.
  if (apiPathMatches(req.url, '/api/onchain/rpc')) {
    if (req.method === 'GET') {
      if (!authorizeMutatingRequest(req, res)) return;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(getOnchainRpcStatus()));
      return;
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      if (!authorizeMutatingRequest(req, res)) return;
      void readLimitedRequestBody(req, res, { maxBytes: 16 * 1024 }).then(async (result) => {
        if (!result.ok) return;
        try {
          const body = JSON.parse(result.body || '{}') as { overrides?: OnchainRpcConfig };
          saveOnchainRpcOverrides(body.overrides ?? {});
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ ok: true, ...getOnchainRpcStatus() }));
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Failed to save RPC config';
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: msg }));
        }
      });
      return;
    }
    next();
    return;
  }

  if (apiPathMatches(req.url, '/api/onchain')) {
    if (req.method !== 'POST') {
      next();
      return;
    }
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { maxBytes: 256 * 1024 }).then(async (result) => {
      if (!result.ok) return;
      try {
        const body = JSON.parse(result.body || '{}') as {
          address?: string;
          tokens?: unknown;
          refresh?: boolean;
        };
        const address = typeof body.address === 'string' ? body.address : '';
        const snapshot = await fetchOnchainBalances({
          address,
          tokens: body.tokens,
          bypassCache: Boolean(body.refresh),
        });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'On-chain fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, balances: [] }));
      }
    });
    return;
  }

  if (apiPathMatches(req.url, '/api/derivatives-analysis')) {
    if (req.method !== 'GET') {
      next();
      return;
    }

    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const interval = url.searchParams.get('interval');
        const snapshot = await fetchDerivativesAnalysisSnapshot(interval);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(snapshot));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Derivatives analysis fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/crypto/prices')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const data = await fetchCoinGeckoPrices(url.searchParams.get('ids'));
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(data));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Crypto prices fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/markets/fear-greed')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        const upstream = await fetch('https://api.alternative.me/fng/?limit=8&format=json');
        const text = await upstream.text();
        res.statusCode = upstream.ok ? 200 : 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(upstream.ok ? text : JSON.stringify({ error: `Fear&Greed HTTP ${upstream.status}` }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Fear&Greed fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/markets/crypto-global')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const cg = await fetch('https://api.coingecko.com/api/v3/global');
        if (cg.ok) {
          res.statusCode = 200;
          res.end(await cg.text());
          return;
        }
        // CoinGecko often 429 — fall back to Coinpaprika, normalize to CG shape.
        const paprika = await fetch('https://api.coinpaprika.com/v1/global');
        if (paprika.ok) {
          const j = (await paprika.json()) as {
            market_cap_usd?: number;
            volume_24h_usd?: number;
            bitcoin_dominance_percentage?: number;
          };
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              data: {
                market_cap_percentage: {
                  btc: j.bitcoin_dominance_percentage ?? null,
                  // Paprika /global has no ETH dominance — client shows BTC + Остальные.
                  eth: null,
                },
                total_market_cap: { usd: j.market_cap_usd ?? null },
                total_volume: { usd: j.volume_24h_usd ?? null },
              },
              source: 'coinpaprika',
            }),
          );
          return;
        }
        res.statusCode = 502;
        res.end(
          JSON.stringify({
            error: `CoinGecko global HTTP ${cg.status}; Coinpaprika HTTP ${paprika.status}`,
          }),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Crypto global fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/stock/search')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const { searchYahooSymbols } = await import('./stockSearch.ts');
        const hits = await searchYahooSymbols(url.searchParams.get('query') ?? '');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ quotes: hits }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Stock search failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, quotes: [] }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/crypto/search')) {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const data = await fetchCoinGeckoSearch(url.searchParams.get('query') ?? '');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(data));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Crypto search failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, coins: [] }));
      }
    })();
    return;
  }

  if (pathOnly === '/api/extended-candles' && req.method === 'GET') {
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    const symbol = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('symbol') ?? '';
    void (async () => {
      try {
        const candles = await fetchYahooHourlyCandles(symbol);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ candles }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Candles fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, candles: [] }));
      }
    })();
    return;
  }

  if (req.url?.startsWith('/api/markets/stocks')) {
    if (req.method !== 'GET') {
      next();
      return;
    }

    void (async () => {
      try {
        const force = req.url?.includes('refresh=1') ?? false;
        const bundle = await fetchStockQuotes(force);
        const total = bundle.stocks.length + bundle.etf.length + bundle.indices.length;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        if (total === 0) {
          res.statusCode = 502;
          res.end(
            JSON.stringify({ ...bundle, error: 'Yahoo Finance вернул пустой список котировок' }),
          );
          return;
        }
        res.end(JSON.stringify(bundle));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Stock quotes fetch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ stocks: [], etf: [], indices: [], error: msg }));
      }
    })();
    return;
  }

  if (pathOnly === '/api/whale-telegram/send-test' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await sendWhaleTelegramTest();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!result.ok) {
        res.statusCode = result.error === 'Bot not found' ? 404 : 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Send failed' }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    })();
    return;
  }

  if (pathOnly === '/api/whale-telegram/send-summary-now' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await sendWhaleTelegramSummaryNow();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!result.ok) {
        res.statusCode = result.error === 'Bot not found' ? 404 : 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Send failed' }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    })();
    return;
  }

  if (pathOnly === '/api/portfolio-risk/telemetry' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then(async (result) => {
      if (!result.ok) return;
      try {
        const parsed = parsePortfolioRiskTelemetry(result.body);
        if (!parsed) {
          sendBadRequest(res, 'Invalid portfolio risk telemetry');
          return;
        }
        writePortfolioRiskTelemetry(parsed);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: true }));
      } catch {
        sendBadRequest(res, 'Invalid portfolio risk telemetry');
      }
    });
    return;
  }

  if (pathOnly === '/api/journal-digest/live-cache' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then(async (result) => {
      if (!result.ok) return;
      try {
        const parsed = parseJsonBody(result.body) as {
          walletAddresses?: string[];
          openTrades?: unknown[];
          walletLabels?: Record<string, string>;
        } | null;
        const openTrades = (parsed?.openTrades ?? [])
          .map((row) => migrateDigestTradeForCache(row))
          .filter((row): row is NonNullable<typeof row> => row != null);
        writeJournalDigestLiveCache({
          walletAddresses: Array.isArray(parsed?.walletAddresses) ? parsed.walletAddresses : [],
          openTrades,
        });
        if (parsed?.walletLabels && typeof parsed.walletLabels === 'object') {
          writeJournalWalletLabels(parsed.walletLabels);
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: true }));
      } catch {
        sendBadRequest(res, 'Invalid live cache payload');
      }
    });
    return;
  }

  if (pathOnly === '/api/journal-telegram-trades-export/live-positions' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await previewJournalTradesExportLivePositions();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (!result.ok) {
        res.statusCode = 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Fetch failed', positions: [] }));
        return;
      }
      res.end(JSON.stringify(result));
    })();
    return;
  }

  if (pathOnly === '/api/journal-telegram-trades-export/send-test' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await sendJournalTradesExportTest();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!result.ok) {
        res.statusCode = result.error === 'Bot not found' ? 404 : 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Send failed' }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    })();
    return;
  }

  if (pathOnly === '/api/journal-telegram-digest/send-test' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await sendJournalDigestTest();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!result.ok) {
        res.statusCode = result.error === 'Bot not found' ? 404 : 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Send failed' }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    })();
    return;
  }

  if (pathOnly === '/api/journal-telegram-digest/send-now' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      const result = await deliverJournalDigest(loadJournalDigestConfig(), { force: true });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!result.ok) {
        res.statusCode = result.error === 'Bot not found' ? 404 : 502;
        res.end(JSON.stringify({ ok: false, error: result.error ?? 'Send failed' }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    })();
    return;
  }

  if (pathOnly === '/api/telegram-send' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then(async (result) => {
      if (!result.ok) return;
      try {
        const parsed = parseJsonBody(result.body) as { botId?: string; text?: string } | null;
        if (!parsed || typeof parsed !== 'object') {
          sendBadRequest(res, 'Invalid payload');
          return;
        }
        const botId = typeof parsed.botId === 'string' ? parsed.botId.trim() : '';
        const text = typeof parsed.text === 'string' ? parsed.text : '';
        if (!botId || !text.trim()) {
          sendBadRequest(res, 'botId and text required');
          return;
        }
        // Read-only: never rewrite telegram-bots.json.
        const bot = readTelegramBotsFromDiskNoMigrate().find((b) => b.id === botId);
        if (!bot || !bot.botToken) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Bot not found' }));
          return;
        }
        const send = await sendTelegramMessage(bot.botToken, bot.chatId, text);
        res.statusCode = send.ok ? 200 : 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(send.ok ? { ok: true } : { ok: false, error: send.error }));
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Send failed' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/telegram-bot/test' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then(async (result) => {
      if (!result.ok) return;
      try {
        const parsed = parseJsonBody(result.body) as {
          botId?: string;
          botToken?: string;
          chatId?: string;
        } | null;
        if (!parsed || typeof parsed !== 'object') {
          sendBadRequest(res, 'Invalid payload');
          return;
        }
        let token = typeof parsed.botToken === 'string' ? parsed.botToken.trim() : '';
        let chatId = typeof parsed.chatId === 'string' ? parsed.chatId.trim() : '';
        if (parsed.botId) {
          const bot = findTelegramBotById(parsed.botId);
          if (!bot) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: 'Bot not found' }));
            return;
          }
          token = bot.botToken;
          chatId = bot.chatId;
        }
        if (!token || !chatId) {
          sendBadRequest(res, 'botToken and chatId required');
          return;
        }
        const send = await testTelegramBotDelivery(token, chatId);
        res.statusCode = send.ok ? 200 : 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(send));
      } catch {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Test failed' }));
      }
    });
    return;
  }

  if (pathOnly === '/api/price-alert-quotes-batch' && req.method === 'POST') {
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void readLimitedRequestBody(req, res, { requireJsonContentType: true }).then(async (result) => {
      if (!result.ok) return;
      try {
        const body = parseJsonBody(result.body) as { items?: unknown } | null;
        const rawItems = body?.items;
        if (!Array.isArray(rawItems)) {
          sendBadRequest(res, 'Expected items array');
          return;
        }
        const items: Array<{
          key: string;
          assetClass: PriceAlertAssetClass;
          quoteId: string;
          displaySymbol?: string;
        }> = [];
        for (const row of rawItems) {
          if (!row || typeof row !== 'object') continue;
          const item = row as Record<string, unknown>;
          const key = typeof item.key === 'string' ? item.key : '';
          const assetClass = item.assetClass;
          const quoteId = typeof item.quoteId === 'string' ? item.quoteId.trim() : '';
          const displaySymbol =
            typeof item.displaySymbol === 'string' ? item.displaySymbol.trim() : undefined;
          if (
            !key ||
            !quoteId ||
            (assetClass !== 'crypto' && assetClass !== 'stock' && assetClass !== 'commodity')
          ) {
            continue;
          }
          items.push({ key, assetClass, quoteId, displaySymbol });
        }
        const map = await fetchPriceAlertQuotesBatch(items);
        const prices: Record<string, number | null> = {};
        for (const item of items) {
          const price = map.get(item.key);
          prices[item.key] = price != null ? price : null;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ prices }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Quote batch failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, prices: {} }));
      }
    });
    return;
  }

  if (pathOnly === '/api/price-alert-quote' && req.method === 'GET') {
    if (!isLocalhostAddress(req)) {
      rejectUnauthorized(res);
      return;
    }
    void (async () => {
      try {
        const url = new URL(req.url ?? '', 'http://localhost');
        const assetClass = url.searchParams.get('assetClass') as PriceAlertAssetClass | null;
        const quoteId = url.searchParams.get('quoteId') ?? '';
        if (
          assetClass !== 'crypto' &&
          assetClass !== 'stock' &&
          assetClass !== 'commodity'
        ) {
          sendBadRequest(res, 'Invalid assetClass');
          return;
        }
        const price = await fetchPriceAlertQuoteUsd(assetClass, quoteId);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ priceUsd: price }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Quote failed';
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: msg, priceUsd: null }));
      }
    })();
    return;
  }

  next();
}
