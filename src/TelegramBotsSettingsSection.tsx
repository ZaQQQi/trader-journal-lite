import { useCallback, useEffect, useState } from 'react';
import { Bot, Send, Trash2 } from 'lucide-react';
import {
  countRulesForBot,
  normalizeBotName,
  normalizeTelegramBotToken,
  normalizeTelegramChatId,
  type TelegramBotConfig,
} from '@/priceAlertTypes';
import {
  ensureTelegramBotsFileSynced,
  loadTelegramBots,
  saveTelegramBots,
} from '@/telegramBotStorage';
import { loadPriceAlertsLocal } from '@/priceAlertsStorage';
import { digestUsesBot } from '@/journalDigestTypes';
import { loadJournalDigestLocal } from '@/journalDigestStorage';
import { whaleTelegramUsesBot } from '@/whaleTelegramTypes';
import { loadWhaleTelegramLocal } from '@/whaleTelegramStorage';
import { testTelegramBotApi } from '@/priceAlertApi';
import { usePreferences } from '@/PreferencesContext';

export default function TelegramBotsSettingsSection() {
  const { t } = usePreferences();
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await ensureTelegramBotsFileSynced();
      setBots(await loadTelegramBots());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function persist(next: TelegramBotConfig[]) {
    setBots(next);
    await saveTelegramBots(next);
  }

  async function handleAdd() {
    setFormError(null);
    const botName = normalizeBotName(name);
    const botToken = normalizeTelegramBotToken(token);
    const chat = normalizeTelegramChatId(chatId);
    if (!botName) {
      setFormError(t('settings.telegramBotNameInvalid'));
      return;
    }
    if (!botToken) {
      setFormError(t('settings.telegramBotTokenInvalid'));
      return;
    }
    if (!chat) {
      setFormError(t('settings.telegramBotChatInvalid'));
      return;
    }
    const row: TelegramBotConfig = {
      id: crypto.randomUUID(),
      name: botName,
      botToken,
      chatId: chat,
      createdAt: new Date().toISOString(),
    };
    await persist([...bots, row]);
    setName('');
    setToken('');
    setChatId('');
  }

  async function handleRemove(bot: TelegramBotConfig) {
    const alertRules = countRulesForBot(loadPriceAlertsLocal(), bot.id);
    const digest = loadJournalDigestLocal();
    const digestUsed = digestUsesBot(digest, bot.id) ? 1 : 0;
    const whaleTg = loadWhaleTelegramLocal();
    const whaleUsed = whaleTelegramUsesBot(whaleTg, bot.id) ? 1 : 0;
    const used = alertRules + digestUsed + whaleUsed;
    if (used > 0 && !window.confirm(t('settings.telegramBotDeleteConfirm', { n: used }))) {
      return;
    }
    await persist(bots.filter((b) => b.id !== bot.id));
  }

  async function handleTest(bot: TelegramBotConfig) {
    setBusyId(bot.id);
    setTestStatus(null);
    const result = await testTelegramBotApi({ botId: bot.id });
    setBusyId(null);
    setTestStatus(
      result.ok ? t('settings.telegramBotTestOk') : t('settings.telegramBotTestFail', { error: result.error ?? '?' }),
    );
  }

  async function handleTestDraft() {
    setFormError(null);
    const botToken = normalizeTelegramBotToken(token);
    const chat = normalizeTelegramChatId(chatId);
    if (!botToken || !chat) {
      setFormError(t('settings.telegramBotTestNeedFields'));
      return;
    }
    setBusyId('draft');
    setTestStatus(null);
    const result = await testTelegramBotApi({ botToken, chatId: chat });
    setBusyId(null);
    setTestStatus(
      result.ok ? t('settings.telegramBotTestOk') : t('settings.telegramBotTestFail', { error: result.error ?? '?' }),
    );
  }

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-2 flex items-center gap-2 text-ink-300">
        <Bot size={15} />
        <h3 className="text-sm font-medium">{t('settings.telegramBotsTitle')}</h3>
      </div>
      <p className="mb-3 text-xs text-ink-500">{t('settings.telegramBotsHint')}</p>

      {loading ? (
        <p className="text-xs text-ink-500">{t('priceAlerts.loading')}</p>
      ) : bots.length === 0 ? (
        <p className="mb-3 text-xs text-ink-600">{t('settings.telegramBotsEmpty')}</p>
      ) : (
        <ul className="mb-4 space-y-2">
          {bots.map((bot) => (
            <li
              key={bot.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-800 bg-ink-900 px-3 py-2"
            >
              <div>
                <p className="text-sm font-medium text-ink-100">{bot.name}</p>
                <p className="text-xs text-ink-500">
                  chat {bot.chatId}
                  {bot.tokenNeedsReentry
                    ? ` · ${t('settings.telegramBotTokenNeedsReentry')}`
                    : ` · token …${bot.botToken.slice(-6)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === bot.id || bot.tokenNeedsReentry}
                  onClick={() => void handleTest(bot)}
                  className="fluent-focus flex items-center gap-1 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-300 hover:bg-ink-850 disabled:opacity-50"
                >
                  <Send size={13} />
                  {t('settings.telegramBotTest')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleRemove(bot)}
                  className="fluent-focus rounded-lg border border-ink-700 p-1.5 text-ink-500 hover:text-danger"
                  aria-label={t('priceAlerts.delete')}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2 rounded-lg border border-ink-800 bg-ink-900/60 p-3">
        <p className="text-xs font-medium text-ink-400">{t('settings.telegramBotAddTitle')}</p>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setFormError(null);
          }}
          placeholder={t('settings.telegramBotNamePlaceholder')}
          className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
        />
        <input
          type="password"
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            setFormError(null);
          }}
          placeholder={t('settings.telegramBotTokenPlaceholder')}
          className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
          autoComplete="off"
        />
        <input
          type="text"
          value={chatId}
          onChange={(e) => {
            setChatId(e.target.value);
            setFormError(null);
          }}
          placeholder={t('settings.telegramBotChatPlaceholder')}
          className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleAdd()}
            className="fluent-focus rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ink-950 hover:bg-accent-strong"
          >
            {t('settings.telegramBotAdd')}
          </button>
          <button
            type="button"
            disabled={busyId === 'draft'}
            onClick={() => void handleTestDraft()}
            className="fluent-focus rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-200 hover:bg-ink-850"
          >
            {t('settings.telegramBotTest')}
          </button>
        </div>
        {formError && <p className="text-xs text-danger">{formError}</p>}
        {testStatus && <p className="text-xs text-ink-400">{testStatus}</p>}
      </div>
    </section>
  );
}
