import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Plus, Send, Trash2 } from 'lucide-react';
import type { TelegramBotConfig } from '@/priceAlertTypes';
import {
  ensureTelegramBotsFileSynced,
  loadTelegramBots,
  TELEGRAM_BOTS_CHANGED_EVENT,
} from '@/telegramBotStorage';
import {
  DEFAULT_JOURNAL_TELEGRAM_DIGEST,
  normalizeIntervalHours,
  normalizeSendTime,
  normalizeSendTimesForEdit,
  normalizeTimezone,
  suggestNextSendTime,
  type JournalDigestScheduleMode,
  type JournalTelegramDigestConfig,
} from '@/journalDigestTypes';
import { loadJournalDigest, saveJournalDigest } from '@/journalDigestStorage';
import { sendJournalDigestTestApi } from '@/journalDigestApi';
import { syncJournalDigestLiveCacheFromLocalStorage } from '@/journalDigestLiveCacheApi';
import { usePreferences } from '@/PreferencesContext';

function withEditSendTimes(
  config: JournalTelegramDigestConfig,
): JournalTelegramDigestConfig {
  const sendTimes = normalizeSendTimesForEdit(config.sendTimes, config.sendTime);
  return {
    ...config,
    sendTimes,
    sendTime: sendTimes[0] ?? DEFAULT_JOURNAL_TELEGRAM_DIGEST.sendTime,
  };
}

export default function JournalDigestSettingsSection() {
  const { t } = usePreferences();
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);
  const [config, setConfig] = useState<JournalTelegramDigestConfig>(
    DEFAULT_JOURNAL_TELEGRAM_DIGEST,
  );
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [sendBusy, setSendBusy] = useState(false);

  const loadBotsIntoState = useCallback(async () => {
    setBots(await loadTelegramBots());
  }, []);

  const refreshBots = useCallback(async () => {
    await ensureTelegramBotsFileSynced();
    await loadBotsIntoState();
  }, [loadBotsIntoState]);

  const refresh = useCallback(async () => {
    try {
      await refreshBots();
      const loaded = withEditSendTimes(await loadJournalDigest());
      if (!loaded.timezone || loaded.timezone === DEFAULT_JOURNAL_TELEGRAM_DIGEST.timezone) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz && normalizeTimezone(tz)) {
          loaded.timezone = tz;
        }
      }
      setConfig(loaded);
    } finally {
      setReady(true);
    }
  }, [refreshBots]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onBotsChanged = () => {
      void loadBotsIntoState();
    };
    window.addEventListener(TELEGRAM_BOTS_CHANGED_EVENT, onBotsChanged);
    return () => window.removeEventListener(TELEGRAM_BOTS_CHANGED_EVENT, onBotsChanged);
  }, [loadBotsIntoState]);

  const botOptions = useMemo(
    () => bots.map((b) => ({ id: b.id, label: b.name })),
    [bots],
  );

  async function persist(next: JournalTelegramDigestConfig) {
    // Keep UI row order (normalizeSendTimes sorts for disk only via storage prepare).
    const draft = withEditSendTimes(next);
    setConfig(draft);
    setSaving(true);
    try {
      await saveJournalDigest(draft);
    } finally {
      setSaving(false);
    }
  }

  function patch(partial: Partial<JournalTelegramDigestConfig>) {
    void persist({ ...config, ...partial });
  }

  const sendTimesForEdit = normalizeSendTimesForEdit(config.sendTimes, config.sendTime);

  async function handleSendTest() {
    setSendBusy(true);
    setStatus(null);
    await syncJournalDigestLiveCacheFromLocalStorage();
    const result = await sendJournalDigestTestApi();
    setSendBusy(false);
    setStatus(
      result.ok
        ? t('settings.journalDigestSendOk')
        : t('settings.journalDigestSendFail', { error: result.error ?? '?' }),
    );
  }

  if (!ready) {
    return (
      <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4 text-sm text-ink-500">
        {t('settings.journalDigestLoading')}
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-2 flex items-center gap-2 text-ink-300">
        <CalendarClock size={15} />
        <h3 className="text-sm font-medium">{t('settings.journalDigestTitle')}</h3>
      </div>
      <p className="mb-4 text-xs text-ink-500">{t('settings.journalDigestHint')}</p>

      <label className="mb-3 flex cursor-pointer items-center justify-between gap-3 text-sm text-ink-200">
        <span>{t('settings.journalDigestEnabled')}</span>
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => patch({ enabled: e.target.checked })}
          className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
        />
      </label>

      <label className="mb-3 block text-sm text-ink-200">
        <span className="mb-1 block text-xs text-ink-500">{t('settings.journalDigestBot')}</span>
        <select
          value={config.botId}
          onChange={(e) => patch({ botId: e.target.value })}
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
        >
          <option value="">{t('settings.journalDigestBotPlaceholder')}</option>
          {botOptions.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        {bots.length === 0 && (
          <p className="mt-1 text-xs text-ink-500">{t('settings.journalDigestNeedBot')}</p>
        )}
      </label>

      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-ink-200">
          <span className="mb-1 block text-xs text-ink-500">{t('settings.journalDigestSchedule')}</span>
          <select
            value={config.scheduleMode}
            onChange={(e) => patch({ scheduleMode: e.target.value as JournalDigestScheduleMode })}
            className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm outline-none focus:border-accent"
          >
            <option value="daily">{t('settings.journalDigestScheduleDaily')}</option>
            <option value="interval">{t('settings.journalDigestScheduleInterval')}</option>
          </select>
        </label>
        <div className="min-h-[4.25rem]">
          {config.scheduleMode !== 'daily' && (
            <label className="block text-sm text-ink-200">
              <span className="mb-1 block text-xs text-ink-500">
                {t('settings.journalDigestIntervalHours')}
              </span>
              <input
                type="number"
                min={1}
                max={168}
                value={config.intervalHours}
                onChange={(e) =>
                  patch({ intervalHours: normalizeIntervalHours(Number(e.target.value)) })
                }
                className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </label>
          )}
        </div>
      </div>

      {config.scheduleMode === 'daily' && (
        <div className="mb-3">
          <span className="mb-2 block text-xs text-ink-500">{t('settings.journalDigestSendTimes')}</span>
          <div className="space-y-2">
            {sendTimesForEdit.map((time, index) => (
              <div key={`send-time-${index}`} className="flex items-center gap-2">
                <input
                  type="time"
                  value={time}
                  onChange={(e) => {
                    const norm = normalizeSendTime(e.target.value);
                    if (!norm) return;
                    const next = [...sendTimesForEdit];
                    next[index] = norm;
                    void persist({ ...config, sendTimes: next });
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
                />
                <button
                  type="button"
                  disabled={sendTimesForEdit.length <= 1}
                  title={t('settings.journalDigestRemoveSendTime')}
                  onClick={() => {
                    const next = sendTimesForEdit.filter((_, i) => i !== index);
                    void persist({ ...config, sendTimes: next });
                  }}
                  className="fluent-focus rounded-lg border border-ink-700 p-2 text-ink-400 transition hover:border-ink-600 hover:text-ink-200 disabled:opacity-40"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={sendTimesForEdit.length >= 12}
              onClick={() => {
                const slot = suggestNextSendTime(sendTimesForEdit);
                void persist({
                  ...config,
                  sendTimes: [...sendTimesForEdit, slot],
                });
              }}
              className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 transition hover:border-ink-600 hover:text-ink-100 disabled:opacity-40"
            >
              <Plus size={14} />
              {t('settings.journalDigestAddSendTime')}
            </button>
          </div>
        </div>
      )}

      {config.scheduleMode === 'daily' && (
        <label className="mb-3 block text-sm text-ink-200">
          <span className="mb-1 block text-xs text-ink-500">{t('settings.journalDigestTimezone')}</span>
          <input
            type="text"
            value={config.timezone}
            onChange={(e) =>
              setConfig((prev) => ({ ...prev, timezone: e.target.value }))
            }
            onBlur={(e) => void persist({ ...config, timezone: e.target.value })}
            placeholder="Europe/Moscow"
            className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </label>
      )}

      <p className="mb-2 text-xs font-medium text-ink-400">{t('settings.journalDigestContent')}</p>
      <div className="mb-3 space-y-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            checked={config.includeOpenPositions}
            onChange={(e) => patch({ includeOpenPositions: e.target.checked })}
            className="rounded border-ink-600 bg-ink-900 text-accent"
          />
          {t('settings.journalDigestIncludeOpen')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            checked={config.includeSummary}
            onChange={(e) => patch({ includeSummary: e.target.checked })}
            className="rounded border-ink-600 bg-ink-900 text-accent"
          />
          {t('settings.journalDigestIncludeSummary')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            checked={config.includeClosedPeriod}
            onChange={(e) => patch({ includeClosedPeriod: e.target.checked })}
            className="rounded border-ink-600 bg-ink-900 text-accent"
          />
          {t('settings.journalDigestIncludeClosed')}
        </label>
        <div className="ml-6 min-h-[4.25rem]">
          {config.includeClosedPeriod && (
            <label className="block text-sm text-ink-200">
              <span className="mb-1 block text-xs text-ink-500">
                {t('settings.journalDigestClosedDays')}
              </span>
              <input
                type="number"
                min={1}
                max={365}
                value={config.closedPeriodDays}
                onChange={(e) => patch({ closedPeriodDays: Number(e.target.value) })}
                className="w-24 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </label>
          )}
        </div>
      </div>

      <div className="flex min-h-[2.5rem] flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={sendBusy || !config.botId}
          onClick={() => void handleSendTest()}
          className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/15 disabled:opacity-50"
        >
          <Send size={14} />
          {t('settings.journalDigestSendTest')}
        </button>
        <p className="text-xs text-ink-500">{t('settings.journalDigestSendTestHint')}</p>
        <span
          className={`text-xs text-ink-500 ${saving ? '' : 'invisible'}`}
          aria-hidden={!saving}
        >
          {t('settings.journalDigestSaving')}
        </span>
        {status && <span className="text-xs text-ink-400">{status}</span>}
      </div>
    </section>
  );
}
