import { useCallback, useEffect, useState } from 'react';
import { ModalPortal } from '@/ModalPortal';
import { CloudDownload, Loader2, RefreshCw, X } from 'lucide-react';
import { type Trade } from '@/types';
import { isAsterTrade } from '@/asterFills';
import { reconcileClosedDexTrades, tradesDexReconcileChanged } from '@/dexTradeReconcile';
import { isValidAsterAddress, isValidAsterCredentials } from '@/asterApi';
import {
  hasSavedAsterCredentials,
  loadAsterCredentials,
  refreshAsterKeyPersistStatus,
  resolveAsterFormCredentials,
  saveAsterCredentials,
  saveAsterCredentialsAsync,
  syncAsterTrades,
  syncAsterTradesPublic,
  type AsterKeyPersistStatus,
  type AsterSyncResult,
  type StoredAsterCredentials,
} from '@/asterSync';

type Props = {
  onSync: (trades: Trade[]) => void;
  onReconcile?: (trades: Trade[]) => void;
  existingTrades: Trade[];
  refreshClassName?: string;
  settingsClassName?: string;
  showSettings?: boolean;
  showRefresh?: boolean;
};

function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr || '—';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

const EMPTY_CREDS: StoredAsterCredentials = { user: '', signer: '', privateKey: '' };

export default function AsterSyncButton({
  onSync,
  onReconcile,
  existingTrades,
  refreshClassName,
  settingsClassName,
  showSettings = true,
  showRefresh = true,
}: Props) {
  const [open, setOpen] = useState(false);
  const [creds, setCreds] = useState<StoredAsterCredentials>(EMPTY_CREDS);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [preview, setPreview] = useState<AsterSyncResult | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [diskWarn, setDiskWarn] = useState<string | null>(null);
  const [savingKeys, setSavingKeys] = useState(false);
  const [keyStatus, setKeyStatus] = useState<AsterKeyPersistStatus | null>(null);

  const refreshSaved = useCallback(() => {
    setSaved(hasSavedAsterCredentials());
  }, []);

  const refreshKeyStatus = useCallback(async () => {
    const status = await refreshAsterKeyPersistStatus();
    setKeyStatus(status);
    setSaved(Boolean(status.user));
    setDiskWarn(
      status.sessionReady && !status.diskReady
        ? 'Ключи в сессии, но не записались на диск — после перезапуска снова введите Private key'
        : null,
    );
    return status;
  }, []);

  useEffect(() => {
    refreshSaved();
  }, [refreshSaved]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const status = await refreshKeyStatus();
      const loaded = loadAsterCredentials();
      // Never put private key into the controlled input (PK never shown).
      setCreds({
        user: loaded.user || status.user,
        signer: loaded.signer || status.signer,
        privateKey: '',
      });
    })();
  }, [open, refreshKeyStatus]);

  // Auto-save when the form itself contains a full valid key (user just pasted PK).
  useEffect(() => {
    if (!open || !isValidAsterCredentials(creds)) return;
    const session = loadAsterCredentials();
    if (
      session.user === creds.user.trim().toLowerCase() &&
      session.signer === creds.signer.trim().toLowerCase() &&
      session.privateKey &&
      session.privateKey === creds.privateKey.trim()
    ) {
      return;
    }
    const id = window.setTimeout(() => {
      void (async () => {
        setSavingKeys(true);
        try {
          const result = await saveAsterCredentialsAsync(creds);
          setSaved(true);
          setDiskWarn(
            result.diskPersisted
              ? null
              : 'Ключи в сессии, но не записались на диск — после перезапуска снова введите Private key',
          );
          await refreshKeyStatus();
          // Clear PK from the input after successful save — it stays in session/disk.
          if (result.ok) {
            setCreds((c) => ({ ...c, privateKey: '' }));
          }
        } finally {
          setSavingKeys(false);
        }
      })();
    }, 450);
    return () => window.clearTimeout(id);
  }, [creds, open, refreshKeyStatus]);

  const existingAsterCount = existingTrades.filter(isAsterTrade).length;
  const stored = loadAsterCredentials();
  const formCreds = resolveAsterFormCredentials(creds);
  const canSaveKeys = isValidAsterCredentials(formCreds);

  async function fetchPreview(input: StoredAsterCredentials): Promise<AsterSyncResult> {
    const resolved = resolveAsterFormCredentials(input);
    const result = isValidAsterCredentials(resolved)
      ? await syncAsterTrades(resolved)
      : isValidAsterAddress(resolved.user)
        ? await syncAsterTradesPublic(resolved.user)
        : await syncAsterTrades(resolved);
    const authFailed = result.errors.some((e) => e.includes('корректные данные API'));
    if (isValidAsterCredentials(resolved) && !authFailed) {
      const savedResult = await saveAsterCredentialsAsync(resolved);
      setSaved(true);
      if (!savedResult.diskPersisted) {
        result.errors.push(
          'Ключи в сессии, но не записались на диск — после перезапуска снова введите Private key',
        );
      }
      await refreshKeyStatus();
    } else if (
      isValidAsterAddress(resolved.user) &&
      !authFailed &&
      (result.trades.length > 0 ||
        result.walletPositions.length > 0 ||
        result.errors.length === 0)
    ) {
      // Public Connected DEX: persist User address without wiping a sealed API key on disk.
      if (!isValidAsterCredentials(loadAsterCredentials())) {
        await saveAsterCredentialsAsync({ user: resolved.user, signer: '', privateKey: '' });
      }
      setSaved(true);
    }
    return result;
  }

  async function handlePreview() {
    setLoading(true);
    setPreview(null);
    try {
      setPreview(await fetchPreview(creds));
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickRefresh() {
    if (!saved) {
      setOpen(true);
      return;
    }

    setRefreshing(true);
    setToast(null);
    try {
      await refreshKeyStatus();
      const result = await fetchPreview(loadAsterCredentials());
      if (
        result.errors.length > 0 &&
        result.trades.length === 0 &&
        result.walletPositions.length === 0
      ) {
        setToast({ kind: 'err', text: result.errors.join(' · ') });
        return;
      }

      if (result.trades.length > 0) {
        onSync(result.trades);
        const mismatch =
          result.positionMismatches.length > 0
            ? ` · расхождение: ${result.positionMismatches.length}`
            : '';
        setToast({
          kind: 'ok',
          text: `Обновлено: ${result.trades.length} сделок (${result.closedCount} закр. / ${result.openCount} откр.)${mismatch}`,
        });
        return;
      }

      const { trades: reconciled, closedCount: walletClosed } = reconcileClosedDexTrades(
        existingTrades,
        {
          hlPositions: [],
          asterPositions: result.walletPositions,
          hasHl: false,
          hasAster: true,
        },
      );

      if (walletClosed > 0 && tradesDexReconcileChanged(existingTrades, reconciled)) {
        onReconcile?.(reconciled);
        setToast({
          kind: 'ok',
          text: `Закрыто на бирже: ${walletClosed} поз.`,
        });
        return;
      }

      setToast({ kind: 'err', text: 'Новых сделок не найдено' });
    } catch {
      setToast({ kind: 'err', text: 'Не удалось обновить данные с Aster' });
    } finally {
      setRefreshing(false);
    }
  }

  function handleApply() {
    if (!preview || preview.trades.length === 0) return;
    const resolved = resolveAsterFormCredentials(creds);
    if (isValidAsterAddress(resolved.user) && !isValidAsterCredentials(resolved)) {
      saveAsterCredentials({ user: resolved.user, signer: '', privateKey: '' });
      setSaved(true);
    }
    onSync(preview.trades);
    setOpen(false);
    setPreview(null);
    setToast({
      kind: 'ok',
      text: `Импортировано ${preview.trades.length} сделок с Aster`,
    });
  }

  async function handleClose() {
    const resolved = resolveAsterFormCredentials(creds);
    if (isValidAsterCredentials(resolved)) {
      const result = await saveAsterCredentialsAsync(resolved);
      setSaved(true);
      if (!result.diskPersisted) {
        setToast({
          kind: 'err',
          text: 'Ключи в сессии, но не на диске — после перезапуска снова введите Private key',
        });
      }
      await refreshKeyStatus();
    } else if (
      isValidAsterAddress(creds.user) &&
      !creds.signer.trim() &&
      !creds.privateKey.trim() &&
      !isValidAsterCredentials(loadAsterCredentials())
    ) {
      await saveAsterCredentialsAsync({ user: creds.user, signer: '', privateKey: '' });
      setSaved(true);
    }
    setOpen(false);
    setPreview(null);
  }

  async function handleSaveKeys() {
    const resolved = resolveAsterFormCredentials(creds);
    if (!isValidAsterCredentials(resolved)) {
      setToast({ kind: 'err', text: 'Укажите User, Signer и Private key' });
      return;
    }
    setSavingKeys(true);
    try {
      const result = await saveAsterCredentialsAsync(resolved);
      setSaved(true);
      setCreds((c) => ({ ...c, privateKey: '' }));
      await refreshKeyStatus();
      setDiskWarn(
        result.diskPersisted
          ? null
          : 'Ключи в сессии, но не записались на диск — после перезапуска снова введите Private key',
      );
      setToast({
        kind: result.diskPersisted ? 'ok' : 'err',
        text: result.diskPersisted
          ? 'Ключи сохранены на диск — позиции возьмут entry/маржу'
          : 'Ключи только в сессии (диск недоступен)',
      });
    } finally {
      setSavingKeys(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const keyStatusLine = (() => {
    if (!keyStatus) return null;
    if (keyStatus.diskReady && keyStatus.signer) {
      return {
        kind: 'ok' as const,
        text: `Ключи сохранены ✓ (signer ${shortAddr(keyStatus.signer)})`,
      };
    }
    if (keyStatus.sessionReady && keyStatus.signer) {
      return {
        kind: 'warn' as const,
        text: `Ключи в сессии (signer ${shortAddr(keyStatus.signer)}) — на диск не записаны`,
      };
    }
    return { kind: 'muted' as const, text: 'Ключи не сохранены' };
  })();

  return (
    <>
      {showRefresh && saved && (
        <span className={refreshClassName}>
          <button
            type="button"
            onClick={() => void handleQuickRefresh()}
            disabled={refreshing}
            title={`Обновить сделки Aster · ${shortAddr(stored.user)}`}
            className="fluent-focus flex w-full items-center justify-center gap-2 rounded-lg border border-yellow-400/30 bg-yellow-400/5 px-3 py-2 text-sm font-medium text-yellow-400 transition hover:bg-yellow-400/10 disabled:opacity-50 sm:justify-start"
          >
            {refreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            <span>Обновить Aster</span>
          </button>
        </span>
      )}

      {showSettings && (
        <span className={settingsClassName}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            title={saved ? 'Настройки Aster API' : 'Подключить Aster DEX'}
            className="fluent-focus flex w-full items-center justify-center gap-2 rounded-lg border border-yellow-400/30 bg-yellow-400/5 px-3 py-2 text-sm font-medium text-yellow-400 transition hover:bg-yellow-400/10 sm:justify-start"
          >
            <CloudDownload size={16} />
            <span>{saved ? 'Aster' : 'Aster DEX'}</span>
          </button>
        </span>
      )}

      {toast && (
        <div
          className={`fixed bottom-6 left-1/2 z-[60] max-w-md -translate-x-1/2 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.kind === 'ok'
              ? 'border-success/30 bg-ink-900 text-success'
              : 'border-danger/30 bg-ink-900 text-danger'
          }`}
        >
          {toast.text}
        </div>
      )}

      {open && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-md"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) void handleClose();
            }}
          >
            <div
              className="acrylic mx-4 w-full max-w-md rounded-xl border border-ink-700 p-5"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-semibold">Aster DEX</h3>
                <button
                  type="button"
                  onClick={() => void handleClose()}
                  className="text-ink-400 hover:text-ink-100"
                >
                  <X size={18} />
                </button>
              </div>

              {saved && (
                <div className="mb-4 flex items-center justify-between rounded-lg border border-ink-800 bg-ink-900 px-3 py-2">
                  <div>
                    <p className="text-xs text-ink-500">Подключённый аккаунт</p>
                    <p className="font-mono text-sm text-ink-200">{shortAddr(stored.user)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleQuickRefresh()}
                    disabled={refreshing}
                    className="fluent-focus flex items-center gap-1.5 rounded-lg bg-yellow-400/10 px-3 py-1.5 text-xs font-medium text-yellow-400 transition hover:bg-yellow-400/20 disabled:opacity-50"
                  >
                    {refreshing ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    Обновить
                  </button>
                </div>
              )}

              {keyStatusLine && (
                <div
                  className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                    keyStatusLine.kind === 'ok'
                      ? 'border-success/30 bg-success/5 text-success'
                      : keyStatusLine.kind === 'warn'
                        ? 'border-warning/30 bg-warning/5 text-warning'
                        : 'border-ink-700 bg-ink-900 text-ink-400'
                  }`}
                >
                  {keyStatusLine.text}
                </div>
              )}

              <p className="mb-4 text-xs text-ink-500">
                Для entry / маржи / плеча / фандинга нужны Signer + Private key. Private key в поле
                не показывается после сохранения — только статус выше.
              </p>

              <div className="mb-3 rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-xs text-warning">
                Private key не пишется в localStorage — только в сессию вкладки и зашифрованный файл
                на диске сервера. Используйте отдельный API wallet с ограниченными правами.
              </div>

              {diskWarn && (
                <div className="mb-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger">
                  {diskWarn}
                </div>
              )}

              <label className="mb-1 block text-xs font-medium text-ink-400">
                User (main wallet)
              </label>
              <input
                type="text"
                value={creds.user}
                onChange={(e) => setCreds((c) => ({ ...c, user: e.target.value.trim() }))}
                placeholder="0x…"
                spellCheck={false}
                className="mb-3 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-sm text-ink-100 placeholder:text-ink-600 focus:border-yellow-400 focus:outline-none"
              />

              <label className="mb-1 block text-xs font-medium text-ink-400">
                Signer (API wallet)
              </label>
              <input
                type="text"
                value={creds.signer}
                onChange={(e) => setCreds((c) => ({ ...c, signer: e.target.value.trim() }))}
                placeholder="0x…"
                spellCheck={false}
                className="mb-3 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-sm text-ink-100 placeholder:text-ink-600 focus:border-yellow-400 focus:outline-none"
              />

              <label className="mb-1 block text-xs font-medium text-ink-400">
                Private key (API wallet)
              </label>
              <input
                type="password"
                value={creds.privateKey}
                onChange={(e) => setCreds((c) => ({ ...c, privateKey: e.target.value.trim() }))}
                placeholder={
                  keyStatus?.sessionReady ? '•••• сохранён (введите новый, чтобы заменить)' : '0x…'
                }
                spellCheck={false}
                autoComplete="off"
                className="mb-4 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-sm text-ink-100 placeholder:text-ink-600 focus:border-yellow-400 focus:outline-none"
              />

              <div className="mb-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveKeys()}
                  disabled={savingKeys || !canSaveKeys}
                  className="fluent-focus flex flex-1 items-center justify-center gap-2 rounded-lg border border-yellow-400/40 bg-yellow-400/10 py-2.5 text-sm font-medium text-yellow-300 transition hover:bg-yellow-400/20 disabled:opacity-50"
                >
                  {savingKeys ? <Loader2 size={16} className="animate-spin" /> : null}
                  Сохранить ключи
                </button>
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  disabled={loading || !creds.user.trim()}
                  className="fluent-focus flex flex-1 items-center justify-center gap-2 rounded-lg bg-ink-800 py-2.5 text-sm font-medium text-ink-100 transition hover:bg-ink-700 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Загрузка…
                    </>
                  ) : (
                    'Предпросмотр сделок'
                  )}
                </button>
              </div>

              {preview && (
                <div className="mb-4 space-y-3">
                  {preview.errors.length > 0 ? (
                    <p className="text-sm text-danger">{preview.errors.join(' · ')}</p>
                  ) : (
                    <>
                      <p className="text-sm text-ink-300">
                        Исполнений:{' '}
                        <span className="font-semibold text-ink-100">{preview.fillCount}</span>
                        {' · '}
                        Сделок:{' '}
                        <span className="font-semibold text-success">{preview.trades.length}</span>
                        {' · '}
                        Закрытых:{' '}
                        <span className="font-semibold text-ink-200">{preview.closedCount}</span>
                        {' · '}В работе:{' '}
                        <span className="font-semibold text-yellow-400">{preview.openCount}</span>
                      </p>
                      {existingAsterCount > 0 && (
                        <p className="text-xs text-ink-500">
                          В журнале уже {existingAsterCount} сделок с Aster — при применении они будут
                          заменены.
                        </p>
                      )}
                      {preview.walletPositions.length > 0 && (
                        <div className="rounded-lg border border-ink-800 bg-ink-900 p-3 text-xs text-ink-400">
                          <p className="mb-2 font-medium text-ink-300">Открытые позиции на Aster:</p>
                          <ul className="space-y-1">
                            {preview.walletPositions.map((pos) => (
                              <li key={`${pos.symbol}-${pos.side}`}>
                                {pos.asset} · {pos.side} · {pos.size.toFixed(4)} @{' '}
                                {pos.entryPrice > 0 ? pos.entryPrice.toFixed(2) : '—'}
                                {pos.marginUsed != null && Number.isFinite(pos.marginUsed)
                                  ? ` · margin ${pos.marginUsed.toFixed(2)}`
                                  : ''}
                                {pos.marginType ? ` ${pos.marginType}` : ''}
                                {pos.leverage != null ? ` · ${pos.leverage}x` : ''}
                                {pos.liquidationPrice != null &&
                                  ` · liq ${pos.liquidationPrice.toFixed(2)}`}
                                {pos.fundingKnown && pos.fundingSinceOpen != null
                                  ? ` · fund ${pos.fundingSinceOpen >= 0 ? '+' : ''}${pos.fundingSinceOpen.toFixed(2)}`
                                  : ''}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {preview.positionMismatches.length > 0 && (
                        <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
                          <p className="mb-1 font-medium">Расхождение с биржей:</p>
                          <ul className="space-y-1">
                            {preview.positionMismatches.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {preview.positionMismatches.length === 0 && preview.openCount > 0 && (
                        <p className="text-xs text-success">
                          Открытые perp-позиции совпадают с Aster.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleClose()}
                  className="flex-1 rounded-lg border border-ink-700 py-2.5 text-sm text-ink-300 transition hover:bg-ink-800"
                >
                  {saved ? 'Закрыть' : 'Отмена'}
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={!preview || preview.trades.length === 0}
                  className="flex-1 rounded-lg bg-yellow-400 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-yellow-300 disabled:opacity-50"
                >
                  Применить в журнал
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
