import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fileHasNonEmptyContent,
  isEmptyJsonValue,
  readJsonFileWithBackup,
  writeFileAtomic,
} from './atomicFile.ts';
import { authorizeMutatingRequest } from './localApiSecurity.ts';
import { apiPathMatches, type JsonStoreRoute, type JsonStoreShape } from './localApiPaths.ts';
import {
  MAX_API_BODY_BYTES,
  parseJsonBody,
  readLimitedRequestBody,
  sendBadRequest,
} from './readRequestBody.ts';
import {
  encryptTelegramBotsJson,
  loadTelegramBotsFromDisk,
  saveTelegramBotsToDisk,
  mergeTelegramBotsPreserveSealedTokens,
} from './telegramBotsDisk.ts';
import type { TelegramBotConfig } from '../src/priceAlertTypes.ts';
import {
  mergePortfolioRiskPreserveServerCooldown,
  parsePortfolioRiskConfig,
  preparePortfolioRiskConfigBeforeSave,
} from '../src/portfolioRisk/portfolioRiskTypes.ts';

export const ALLOW_EMPTY_HEADER = 'x-journal-allow-empty';

function isTelegramBotsRoute(route: JsonStoreRoute): boolean {
  return route.apiPath === '/api/telegram-bots';
}

function isPortfolioRiskRoute(route: JsonStoreRoute): boolean {
  return route.apiPath === '/api/portfolio-risk';
}

function getHeader(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

function allowEmptyOverwrite(req: IncomingMessage): boolean {
  const value = getHeader(req, ALLOW_EMPTY_HEADER);
  return value === '1' || value?.toLowerCase() === 'true';
}

function matchesShape(value: unknown, shape: JsonStoreShape): boolean {
  if (shape === 'array') return Array.isArray(value);
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sendConflict(res: ServerResponse, message: string): void {
  if (res.headersSent) return;
  res.statusCode = 409;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

function parseBotsFromBody(parsed: unknown): TelegramBotConfig[] | null {
  if (!Array.isArray(parsed)) return null;
  const out: TelegramBotConfig[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const botToken = typeof row.botToken === 'string' ? row.botToken.trim() : '';
    const chatId = typeof row.chatId === 'string' ? row.chatId.trim() : '';
    const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
    const tokenNeedsReentry = row.tokenNeedsReentry === true;
    if (!id || !name || !chatId) continue;
    if (!botToken && !tokenNeedsReentry) continue;
    out.push({
      id,
      name,
      botToken,
      chatId,
      createdAt,
      ...(tokenNeedsReentry ? { tokenNeedsReentry: true } : {}),
    });
  }
  return out;
}

function rejectEmptyOverwrite(
  req: IncomingMessage,
  res: ServerResponse,
  dataFile: string,
  parsed: unknown,
): boolean {
  if (!isEmptyJsonValue(parsed)) return false;
  if (allowEmptyOverwrite(req)) return false;
  if (!fileHasNonEmptyContent(dataFile)) return false;
  sendConflict(
    res,
    'Refusing to overwrite non-empty data with an empty payload. Send header X-Journal-Allow-Empty: 1 to confirm intentional clear.',
  );
  return true;
}

export function handleJsonStorageRequest(
  req: IncomingMessage,
  res: ServerResponse,
  route: JsonStoreRoute,
): boolean {
  if (!apiPathMatches(req.url, route.apiPath)) return false;

  const { dataFile } = route;

  if (req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return true;
    if (isTelegramBotsRoute(route)) {
      const bots = loadTelegramBotsFromDisk();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(bots));
      return true;
    }
    const recovered = readJsonFileWithBackup(dataFile);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!recovered) {
      // Missing file is an empty store — keep SPA loaders happy (esp. price-alerts).
      res.end(route.shape === 'array' ? '[]' : '{}');
      return true;
    }
    if (recovered.source !== 'primary') {
      res.setHeader('X-Journal-Recovered-From', recovered.source);
    }
    res.end(recovered.raw);
    return true;
  }

  if (req.method === 'POST') {
    if (route.readOnly) {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET');
      res.end('Method Not Allowed');
      return true;
    }
    if (!authorizeMutatingRequest(req, res)) return true;

    void readLimitedRequestBody(req, res, {
      requireJsonContentType: true,
      maxBytes: MAX_API_BODY_BYTES,
    }).then((result) => {
      if (!result.ok) return;

      const parsed = parseJsonBody(result.body);
      if (parsed === null) {
        sendBadRequest(res, 'Invalid JSON');
        return;
      }
      if (!matchesShape(parsed, route.shape)) {
        sendBadRequest(
          res,
          route.shape === 'array' ? 'Expected JSON array' : 'Expected JSON object',
        );
        return;
      }
      if (rejectEmptyOverwrite(req, res, dataFile, parsed)) return;

      fs.mkdirSync(path.dirname(dataFile), { recursive: true });

      if (isTelegramBotsRoute(route)) {
        const bots = parseBotsFromBody(parsed);
        if (bots === null) {
          sendBadRequest(res, 'Expected telegram bots array');
          return;
        }
        const merged = mergeTelegramBotsPreserveSealedTokens(bots);
        const sealed = encryptTelegramBotsJson(merged);
        if (fs.existsSync(dataFile)) {
          try {
            const existing = fs.readFileSync(dataFile, 'utf8');
            if (existing === sealed) {
              res.statusCode = 204;
              res.end();
              return;
            }
          } catch {
            /* rewrite */
          }
        }
        saveTelegramBotsToDisk(merged);
        res.statusCode = 204;
        res.end();
        return;
      }

      if (isPortfolioRiskRoute(route)) {
        const incoming = parsePortfolioRiskConfig(JSON.stringify(parsed));
        let serverConfig = parsePortfolioRiskConfig('{}');
        if (fs.existsSync(dataFile)) {
          try {
            serverConfig = parsePortfolioRiskConfig(fs.readFileSync(dataFile, 'utf8'));
          } catch {
            /* treat as empty */
          }
        }
        const merged = mergePortfolioRiskPreserveServerCooldown(serverConfig, incoming);
        const body = `${JSON.stringify(preparePortfolioRiskConfigBeforeSave(merged), null, 2)}\n`;
        if (fs.existsSync(dataFile)) {
          try {
            const existing = fs.readFileSync(dataFile, 'utf8');
            if (existing === body) {
              res.statusCode = 204;
              res.end();
              return;
            }
          } catch {
            /* rewrite */
          }
        }
        writeFileAtomic(dataFile, body);
        res.statusCode = 204;
        res.end();
        return;
      }

      const body = result.body;
      if (fs.existsSync(dataFile)) {
        try {
          const existing = fs.readFileSync(dataFile, 'utf8');
          if (existing === body) {
            res.statusCode = 204;
            res.end();
            return;
          }
        } catch {
          /* rewrite */
        }
      }
      writeFileAtomic(dataFile, body);
      res.statusCode = 204;
      res.end();
    });
    return true;
  }

  return false;
}
