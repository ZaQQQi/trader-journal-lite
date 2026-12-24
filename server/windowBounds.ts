import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getTraderJournalAppDir } from './appDataPaths.ts';

export type WindowBounds = {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized: boolean;
  updatedAt: string;
};

const MIN_W = 900;
const MIN_H = 600;
const MAX_W = 7680;
const MAX_H = 4320;

export function getWindowBoundsFilePath(): string {
  return path.join(getTraderJournalAppDir(), 'window-bounds.json');
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function isSaneStoredBounds(bounds: WindowBounds): boolean {
  if (bounds.maximized) return true;
  if (bounds.width < MIN_W || bounds.height < MIN_H) return false;
  if (bounds.x < -800 || bounds.y < -200) return false;
  return true;
}

export function normalizeWindowBounds(raw: unknown): WindowBounds | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<WindowBounds> & { force?: boolean };
  const width = clampInt(rec.width, 400, MAX_W, 0);
  const height = clampInt(rec.height, 300, MAX_H, 0);
  if (width < 400 || height < 300) return null;
  const x = clampInt(rec.x, -800, 8000, 40);
  const y = clampInt(rec.y, -200, 4000, 40);
  const maximized = rec.maximized === true;
  const bounds: WindowBounds = {
    width: Math.max(width, maximized ? width : Math.min(width, MAX_W)),
    height: Math.max(height, maximized ? height : Math.min(height, MAX_H)),
    x,
    y,
    maximized,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
  };
  return bounds;
}

export function readWindowBounds(): WindowBounds | null {
  try {
    const file = getWindowBoundsFilePath();
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    const bounds = normalizeWindowBounds(parsed);
    if (!bounds) return null;
    if (!isSaneStoredBounds(bounds)) return null;
    return bounds;
  } catch {
    return null;
  }
}

export function writeWindowBounds(raw: unknown): WindowBounds | null {
  const force = Boolean(raw && typeof raw === 'object' && (raw as { force?: boolean }).force);
  const bounds = normalizeWindowBounds({
    ...(typeof raw === 'object' && raw ? raw : {}),
    updatedAt: new Date().toISOString(),
  });
  if (!bounds) return null;

  // Без force не принимаем «мусор» (типичный dump при закрытии Chrome: 800×500 / off-screen).
  if (!force && !isSaneStoredBounds(bounds)) {
    return readWindowBounds();
  }

  // Явное сохранение кнопкой: если размеры мелкие — всё равно пишем, но поднимем до минимума restore.
  const toWrite: WindowBounds = force
    ? {
        ...bounds,
        width: Math.max(bounds.width, MIN_W),
        height: Math.max(bounds.height, MIN_H),
        x: Math.max(-100, Math.min(bounds.x, 4000)),
        y: Math.max(0, Math.min(bounds.y, 2000)),
      }
    : bounds;

  try {
    fs.mkdirSync(getTraderJournalAppDir(), { recursive: true });
    writeFileAtomic(getWindowBoundsFilePath(), `${JSON.stringify(toWrite, null, 2)}\n`);
    return toWrite;
  } catch {
    return null;
  }
}
