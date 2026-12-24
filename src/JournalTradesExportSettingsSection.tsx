import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileJson, Plus, Send, Trash2 } from 'lucide-react';
import type { TelegramBotConfig } from '@/priceAlertTypes';
import {
  ensureTelegramBotsFileSynced,
  loadTelegramBots,
  TELEGRAM_BOTS_CHANGED_EVENT,
} from '@/telegramBotStorage';
import {
  DEFAULT_JOURNAL_TRADES_EXPORT,
  normalizeSendTime,
  normalizeSendTimesForEdit,
  normalizeTimezone,
  suggestNextSendTime,
  type JournalTradesExportConfig,
} from '@/journalTradesExportTypes';
import {
  loadJournalTradesExport,
  saveJournalTradesExport,
} from '@/journalTradesExportStorage';
import { sendJournalTradesExportTestApi } from '@/journalTradesExportApi';
import { syncJournalDigestLiveCacheFromLocalStorage } from '@/journalDigestLiveCacheApi';
import { usePreferences } from '@/PreferencesContext';

function withEditSendTimes(config: JournalTradesExportConfig): JournalTradesExportConfig {
  const sendTimes = normalizeSendTimesForEdit(config.sendTimes, config.sendTime);
  return {
    ...config,
    sendTimes,
    sendTime: sendTimes[0] ?? DEFAULT_JOURNAL_TRADES_EXPORT.sendTime,
  };
}

export default function JournalTradesExportSettingsSection() {
  const { t } = usePreferences();
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);
  const [config, setConfig] = useState<JournalTradesExportConfig>(DEFAULT_JOURNAL_TRADES_EXPORT);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [sendBusy, setSendBusy] = useState(false);

  /** Load bots into state only — never sync-to-disk (that would re-fire the bots event). */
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
      const loaded = withEditSendTimes(await loadJournalTradesExport());
      if (!loaded.timezone) {
        loaded.timezone = DEFAULT_JOURNAL_TRADES_EXPORT.timezone;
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

  async function persist(next: JournalTradesExportConfig) {
    const draft = withEditSendTimes(next);
    setConfig(draft);
    setSaving(true);
    try {
      await saveJournalTradesExport(draft);
    } finally {
      setSaving(false);
    }
  }

  function patch(partial: Partial<JournalTradesExportConfig>) {
    void persist({ ...config, ...partial });
  }

  const sendTimesForEdit = normalizeSendTimesForEdit(config.sendTimes, config.sendTime);

  async function handleSendTest() {
    setSendBusy(true);
    setStatus(null);
    // Push own-wallet labels; server then refreshes HL/Aster (like «Обновить»).
    await syncJournalDigestLiveCacheFromLocalStorage();
    const result = await sendJournalTradesExportTestApi();
    setSendBusy(false);
    setStatus(
      result.ok
        ? t('settings.tradesExportSendOk')
        : t('settings.tradesExportSendFail', { error: result.error ?? '?' }),
    );
  }

  if (!ready) {
    return (
      <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4 text-sm text-ink-500">
        {t('settings.tradesExportLoading')}
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-2 flex items-center gap-2 text-ink-300">
        <FileJson size={15} />
        <h3 className="text-sm font-medium">{t('settings.tradesExportTitle')}</h3>
      </div>
      <p className="mb-4 text-xs text-ink-500">{t('settings.tradesExportHint')}</p>

      <label className="mb-3 flex cursor-pointer items-center justify-between gap-3 text-sm text-ink-200">
        <span>{t('settings.tradesExportEnabled')}</span>
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => patch({ enabled: e.target.checked })}
          className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
        />
      </label>

      <label className="mb-3 block text-sm text-ink-200">
        <span className="mb-1 block text-xs text-ink-500">{t('settings.tradesExportBot')}</span>
        <select
          value={config.botId}
          onChange={(e) => patch({ botId: e.target.value })}
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
        >
          <option value="">{t('settings.tradesExportBotPlaceholder')}</option>
          {botOptions.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        {bots.length === 0 && (
          <p className="mt-1 text-xs text-ink-500">{t('settings.tradesExportNeedBot')}</p>
        )}
      </label>

      <label className="mb-3 block text-sm text-ink-200">
        <span className="mb-1 block text-xs text-ink-500">{t('settings.tradesExportChatId')}</span>
        <input
          type="text"
          value={config.chatId}
          onChange={(e) => setConfig((prev) => ({ ...prev, chatId: e.target.value }))}
          onBlur={(e) => void persist({ ...config, chatId: e.target.value })}
          placeholder={t('settings.tradesExportChatIdPlaceholder')}
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
          autoComplete="off"
        />
        <p className="mt-1 text-xs text-ink-500">{t('settings.tradesExportChatIdHint')}</p>
      </label>

      <div className="mb-3">
        <span className="mb-2 block text-xs text-ink-500">{t('settings.tradesExportSendTimes')}</span>
        <div className="space-y-2">
          {sendTimesForEdit.map((time, index) => (
            <div key={`export-time-${index}`} className="flex items-center gap-2">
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
                title={t('settings.tradesExportRemoveSendTime')}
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
            {t('settings.tradesExportAddSendTime')}
          </button>
        </div>
      </div>

      <label className="mb-3 block text-sm text-ink-200">
        <span className="mb-1 block text-xs text-ink-500">{t('settings.tradesExportTimezone')}</span>
        <input
          type="text"
          value={config.timezone}
          onChange={(e) => setConfig((prev) => ({ ...prev, timezone: e.target.value }))}
          onBlur={(e) => {
            const tz = e.target.value;
            const ok = normalizeTimezone(tz);
            void persist({
              ...config,
              timezone: ok ?? DEFAULT_JOURNAL_TRADES_EXPORT.timezone,
            });
          }}
          placeholder="Europe/Minsk"
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm outline-none focus:border-accent"
        />
      </label>

      <div className="flex min-h-[2.5rem] flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={sendBusy || !config.botId}
          onClick={() => void handleSendTest()}
          className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/15 disabled:opacity-50"
        >
          <Send size={14} />
          {t('settings.tradesExportSendTest')}
        </button>
        <p className="text-xs text-ink-500">{t('settings.tradesExportSendTestHint')}</p>
        <span
          className={`text-xs text-ink-500 ${saving ? '' : 'invisible'}`}
          aria-hidden={!saving}
        >
          {t('settings.tradesExportSaving')}
        </span>
        {status && <span className="text-xs text-ink-400">{status}</span>}
      </div>
    </section>
  );
}
