import { DEFAULT_JOURNAL_CHARTS, type JournalChartSettings } from '@/preferencesStorage';
import { normalizeChartInterval } from '@/chartIntervals';
import { getSessionProfileId } from '@/profileSession';

const PROFILE_RECORD_PREFIX = 'trade-journal:profile:v1:';
const PROFILES_INDEX_KEY = 'trade-journal:profiles-index:v1';

function normalize(raw: Partial<JournalChartSettings> | null | undefined): JournalChartSettings {
  const interval = normalizeChartInterval(raw?.interval, DEFAULT_JOURNAL_CHARTS.interval);
  return {
    left:
      typeof raw?.left === 'string' && raw.left.trim()
        ? raw.left.trim()
        : DEFAULT_JOURNAL_CHARTS.left,
    right:
      typeof raw?.right === 'string' && raw.right.trim()
        ? raw.right.trim()
        : DEFAULT_JOURNAL_CHARTS.right,
    activeSlot: raw?.activeSlot === 'right' ? 'right' : 'left',
    interval,
    leftInterval: normalizeChartInterval(raw?.leftInterval ?? raw?.interval, interval),
    rightInterval: normalizeChartInterval(raw?.rightInterval ?? raw?.interval, interval),
  };
}

function resolveProfileId(profileId?: string | null): string | null {
  if (profileId) return profileId;
  const sessionId = getSessionProfileId();
  if (sessionId) return sessionId;
  try {
    const raw = localStorage.getItem(PROFILES_INDEX_KEY);
    if (!raw) return null;
    const index = JSON.parse(raw) as { lastProfileId?: string | null };
    return index.lastProfileId ?? null;
  } catch {
    return null;
  }
}

/** Читает настройки графиков из записи профиля в localStorage (не из vault). */
export function loadProfileChartSettings(profileId?: string | null): JournalChartSettings | null {
  const id = resolveProfileId(profileId);
  if (!id) return null;
  try {
    const raw = localStorage.getItem(`${PROFILE_RECORD_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { journalCharts?: Partial<JournalChartSettings> };
    if (!parsed.journalCharts) return null;
    return normalize(parsed.journalCharts);
  } catch {
    return null;
  }
}

/** Пишет настройки графиков в запись профиля — переживает перезапуск Chrome. */
export function saveProfileChartSettings(
  settings: JournalChartSettings,
  profileId?: string | null,
): boolean {
  const id = resolveProfileId(profileId);
  if (!id) return false;
  try {
    const key = `${PROFILE_RECORD_PREFIX}${id}`;
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const record = JSON.parse(raw) as Record<string, unknown>;
    record.journalCharts = normalize(settings);
    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
