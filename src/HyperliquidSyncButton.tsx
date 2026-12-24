import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ModalPortal } from '@/ModalPortal';
import { CloudDownload, Loader2, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { type Trade } from '@/types';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { displayHlFundingSinceOpen, isValidHyperliquidWallet } from '@/hyperliquidApi';
import {
  syncHyperliquidTradesMulti,
  type HyperliquidSyncResult,
} from '@/hyperliquidSync';
import {
  addHyperliquidSyncWallet,
  hasHyperliquidSyncWallets,
  loadHyperliquidSyncWallets,
  removeHyperliquidSyncWallet,
  shortHyperWalletAddress,
  type HyperliquidSyncWallet,
} from '@/hyperliquidSyncWallets';

type Props = {
  onSync: (trades: Trade[]) => void;
  existingTrades: Trade[];
  settingsClassName?: string;
  showSettings?: boolean;
};

export default function HyperliquidSyncButton({
  onSync,
  existingTrades,
  settingsClassName,
  showSettings = true,
}: Props) {
  const [open, setOpen] = useState(false);
  const [walletInput, setWalletInput] = useState('');
  const [walletName, setWalletName] = useState('');
  const [syncWallets, setSyncWallets] = useState<HyperliquidSyncWallet[]>(() =>
    loadHyperliquidSyncWallets(),
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [preview, setPreview] = useState<HyperliquidSyncResult | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const refreshSaved = useCallback(() => {
    setSyncWallets(loadHyperliquidSyncWallets());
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
    if (open) refreshSaved();
  }, [open, refreshSaved]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPreview(null);
        setInputError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const existingHlCount = existingTrades.filter(isHyperliquidTrade).length;
  const hasSavedWallets = hasHyperliquidSyncWallets();
  const walletAddresses = syncWallets.map((w) => w.address);

  async function fetchPreview(): Promise<HyperliquidSyncResult> {
    return syncHyperliquidTradesMulti(walletAddresses);
  }

  function handleAddWallet(e: FormEvent) {
    e.preventDefault();
    const normalized = walletInput.trim().toLowerCase();
    if (!isValidHyperliquidWallet(normalized)) {
      setInputError('Укажите корректный адрес (0x…, 42 символа)');
      return;
    }
    setInputError(null);
    setSyncWallets(addHyperliquidSyncWallet(walletName, normalized));
    setWalletInput('');
    setWalletName('');
    setPreview(null);
  }

  function handleRemoveWallet(id: string) {
    setSyncWallets(removeHyperliquidSyncWallet(id));
    setPreview(null);
  }

  async function handlePreview() {
    if (walletAddresses.length === 0) {
      setInputError('Добавьте хотя бы один кошелёк');
      return;
    }
    setLoading(true);
    setPreview(null);
    try {
      setPreview(await fetchPreview());
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickRefresh() {
    if (!hasSavedWallets) {
      setOpen(true);
      return;
    }

    setRefreshing(true);
    setToast(null);
    try {
      const result = await fetchPreview();
      if (result.errors.length > 0 && result.trades.length === 0) {
        setToast({ kind: 'err', text: result.errors.join(' · ') });
        return;
      }
      if (result.trades.length === 0) {
        setToast({ kind: 'err', text: 'Новых сделок не найдено' });
        return;
      }
      onSync(result.trades);
      const mismatch =
        result.positionMismatches.length > 0
          ? ` · расхождение: ${result.positionMismatches.length}`
          : '';
      setToast({
        kind: 'ok',
        text: `Обновлено: ${result.trades.length} сделок с ${walletAddresses.length} кош. (${result.closedCount} закр. / ${result.openCount} откр.)${mismatch}`,
      });
    } catch {
      setToast({ kind: 'err', text: 'Не удалось обновить данные с Hyperliquid' });
    } finally {
      setRefreshing(false);
    }
  }

  function handleApply() {
    if (!preview || preview.trades.length === 0) return;
    onSync(preview.trades);
    setOpen(false);
    setPreview(null);
    setToast({
      kind: 'ok',
      text: `Импортировано ${preview.trades.length} сделок с ${walletAddresses.length} кош.`,
    });
  }

  function handleClose() {
    setOpen(false);
    setPreview(null);
    setInputError(null);
  }

  const refreshTitle = `Обновить сделки · ${syncWallets.length} кош.`;

  return (
    <>
      {showSettings && (
        <span className={settingsClassName}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            title={hasSavedWallets ? 'Настройки Hyperliquid' : 'Подключить кошельки Hyperliquid'}
            className="fluent-focus flex w-full items-center justify-center gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/10 sm:justify-start"
          >
            <CloudDownload size={16} />
            <span>Hyper DEX</span>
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
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <div
            className="acrylic mx-4 w-full max-w-lg rounded-xl border border-ink-700 p-5"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Hyperliquid</h3>
              <button
                type="button"
                onClick={handleClose}
                className="text-ink-400 hover:text-ink-100"
              >
                <X size={18} />
              </button>
            </div>

            {hasSavedWallets && (
              <div className="mb-4 flex items-center justify-between rounded-lg border border-ink-800 bg-ink-900 px-3 py-2">
                <div>
                  <p className="text-xs text-ink-500">Кошельки для синхронизации</p>
                  <p className="text-sm text-ink-200">{syncWallets.length} подключено</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleQuickRefresh()}
                  disabled={refreshing}
                  title={refreshTitle}
                  className="fluent-focus flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/20 disabled:opacity-50"
                >
                  {refreshing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  Обновить все
                </button>
              </div>
            )}

            <p className="mb-3 text-xs text-ink-500">
              Добавьте один или несколько адресов — сделки подтянутся через публичный API. Приватный
              ключ не нужен.
            </p>

            {syncWallets.length > 0 && (
              <ul className="mb-4 max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-ink-800 bg-ink-900 p-2">
                {syncWallets.map((wallet) => (
                  <li
                    key={wallet.id}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-ink-850"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-200">{wallet.name}</p>
                      <p className="truncate font-mono text-xs text-ink-500">{wallet.address}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveWallet(wallet.id)}
                      title="Удалить из списка"
                      className="shrink-0 rounded-md p-1.5 text-ink-500 hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleAddWallet}
              className="mb-4 space-y-2 rounded-lg border border-ink-800 bg-ink-900/60 p-3"
            >
              <label className="block text-xs font-medium text-ink-400">
                Название (необязательно)
              </label>
              <input
                type="text"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                placeholder="Основной, Sub…"
                className="mb-2 w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 placeholder:text-ink-600 focus:border-accent focus:outline-none"
              />
              <label className="block text-xs font-medium text-ink-400">Адрес кошелька</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={walletInput}
                  onChange={(e) => setWalletInput(e.target.value.trim())}
                  placeholder="0x…"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-sm text-ink-100 placeholder:text-ink-600 focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!walletInput.trim()}
                  className="fluent-focus flex shrink-0 items-center gap-1 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/20 disabled:opacity-50"
                >
                  <Plus size={16} />
                  Добавить
                </button>
              </div>
              {inputError && <p className="text-xs text-danger">{inputError}</p>}
            </form>

            <button
              type="button"
              onClick={() => void handlePreview()}
              disabled={loading || walletAddresses.length === 0}
              className="fluent-focus mb-4 flex w-full items-center justify-center gap-2 rounded-lg bg-ink-800 py-2.5 text-sm font-medium text-ink-100 transition hover:bg-ink-700 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Загрузка…
                </>
              ) : (
                `Предпросмотр сделок (${walletAddresses.length || 0} кош.)`
              )}
            </button>

            {preview && (
              <div className="mb-4 space-y-3">
                {preview.errors.length > 0 && preview.trades.length === 0 ? (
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
                      <span className="font-semibold text-accent">{preview.openCount}</span>
                    </p>
                    {existingHlCount > 0 && (
                      <p className="text-xs text-ink-500">
                        Сделки обновятся только для выбранных кошельков — остальные HL-сделки в
                        журнале сохранятся.
                      </p>
                    )}
                    {preview.walletPositions.length > 0 && (
                      <div className="rounded-lg border border-ink-800 bg-ink-900 p-3 text-xs text-ink-400">
                        <p className="mb-2 font-medium text-ink-300">Открытые позиции:</p>
                        <ul className="max-h-32 space-y-1 overflow-y-auto">
                          {preview.walletPositions.map((pos) => {
                            const fund = displayHlFundingSinceOpen(
                              pos.fundingSinceOpen,
                              pos.side,
                              pos.dex,
                            );
                            const walletTag = pos.walletAddress
                              ? shortHyperWalletAddress(pos.walletAddress)
                              : '';
                            return (
                              <li
                                key={`${pos.walletAddress ?? 'x'}-${pos.dex}-${pos.asset}-${pos.side}`}
                              >
                                {walletTag && <span className="text-ink-500">{walletTag} · </span>}
                                {pos.asset} · {pos.side} · {pos.size.toFixed(4)} @{' '}
                                {pos.entryPrice.toFixed(2)}
                                {pos.liquidationPrice != null &&
                                  ` · liq ${pos.liquidationPrice.toFixed(2)}`}
                                {` · fund ${fund >= 0 ? '+' : ''}${fund.toFixed(2)}`}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {preview.positionMismatches.length > 0 && (
                      <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
                        <p className="mb-1 font-medium">Расхождение с кошельком:</p>
                        <ul className="max-h-24 space-y-1 overflow-y-auto">
                          {preview.positionMismatches.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 rounded-lg border border-ink-700 py-2.5 text-sm text-ink-300 transition hover:bg-ink-800"
              >
                {hasSavedWallets ? 'Закрыть' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={!preview || preview.trades.length === 0}
                className="flex-1 rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong disabled:opacity-50"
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
