import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Database, HardDrive, Save, Upload, X } from 'lucide-react';
import { type Trade } from '@/types';
import { type CryptoHolding } from '@/portfolioTypes';
import { type SpotPurchase } from '@/spotTypes';
import { type WhiteBirdEntry } from '@/whiteBirdTypes';
import {
  BROWSER_STORAGE_KEYS,
  buildAppDataBackup,
  CHROME_PROFILE_HINT,
  FILE_STORAGE_LOCATIONS,
  parseAppDataBackup,
  applyAppDataBackup,
  summarizeBackup,
  type AppDataBackup,
} from '@/appDataBackup';
import { saveExportBackupToDisk } from '@/autoBackupStorage';
import { fetchBackupPaths, formatBackupDirHint } from '@/backupPathsStorage';
import { attachBackupIntegrity, verifyBackupIntegrity } from '@/backupIntegrity';
import { useProfile } from '@/ProfileContext';
import { getSessionMasterKey, verifyProfilePassword } from '@/profileVault';

type Props = {
  trades: Trade[];
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  whiteBirdEntries: WhiteBirdEntry[];
  onClose: () => void;
  onRestore: (data: {
    trades: Trade[];
    holdings: CryptoHolding[];
    spotPurchases: SpotPurchase[];
    whiteBirdEntries: WhiteBirdEntry[];
  }) => void;
};

function formatBackupDate(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DataStorageModal({
  trades,
  holdings,
  spotPurchases,
  whiteBirdEntries,
  onClose,
  onRestore,
}: Props) {
  const { profileId } = useProfile();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<AppDataBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [autoBackupDirHint, setAutoBackupDirHint] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [includeAttachments, setIncludeAttachments] = useState(true);

  const currentSummary = useMemo(
    () => summarizeBackup(buildAppDataBackup(trades, holdings, spotPurchases, whiteBirdEntries)),
    [trades, holdings, spotPurchases, whiteBirdEntries],
  );

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  useEffect(() => {
    void fetchBackupPaths().then((status) => {
      setAutoBackupDirHint(formatBackupDirHint(status, 'auto'));
    });
  }, []);

  async function handleExport() {
    const proceed = window.confirm(
      'Файл backup содержит все данные журнала в открытом виде, включая ключи Aster API, если они настроены.\n\n' +
        'Храните файл как пароль — не отправляйте и не кладите в общие папки.\n\n' +
        'Сохранить backup?',
    );
    if (!proceed) return;

    setExportBusy(true);
    setExportMessage(null);
    setExportError(null);
    try {
      let backup = buildAppDataBackup(trades, holdings, spotPurchases, whiteBirdEntries);
      if (includeAttachments) {
        const { collectTradeAttachmentBlobs } = await import('@/tradeAttachmentBackup');
        backup = {
          ...backup,
          tradeAttachments: await collectTradeAttachmentBlobs(trades),
        };
      }
      const masterKey = getSessionMasterKey();
      if (masterKey) {
        backup = await attachBackupIntegrity(backup, masterKey);
      }

      const saved = await saveExportBackupToDisk(backup);
      if (saved.ok) {
        setExportMessage(`Сохранено: ${saved.path}`);
        return;
      }

      setExportError(saved.error);
    } finally {
      setExportBusy(false);
    }
  }

  function handleFileSelect(file: File | null) {
    setImportPreview(null);
    setImportError(null);
    setRestorePassword('');
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = parseAppDataBackup(text);
      if (result.error || !result.backup) {
        setImportError(result.error ?? 'Не удалось прочитать файл');
        return;
      }
      setImportPreview(result.backup);
    };
    reader.onerror = () => setImportError('Не удалось прочитать файл');
    reader.readAsText(file, 'utf-8');
  }

  async function confirmSignedBackupRestore(backup: AppDataBackup): Promise<boolean> {
    if (!backup.integrity) {
      return window.confirm(
        'Backup без цифровой подписи — содержимое могло быть изменено.\n\n' +
          'Продолжить восстановление?',
      );
    }

    const masterKey = getSessionMasterKey();
    if (masterKey && (await verifyBackupIntegrity(backup, masterKey))) {
      return true;
    }

    return window.confirm(
      'Подпись backup не совпадает с текущим профилем (обычно после пересоздания профиля или отката).\n\n' +
        'Сами данные в файле можно восстановить, но проверить, что файл не меняли после экспорта, уже нельзя.\n\n' +
        'Продолжить восстановление?',
    );
  }

  async function handleImportConfirm() {
    if (!importPreview || !profileId) return;
    if (!restorePassword.trim()) {
      setImportError('Введите пароль профиля для восстановления');
      return;
    }

    setRestoreBusy(true);
    setImportError(null);
    try {
      const passwordOk = await verifyProfilePassword(profileId, restorePassword);
      if (!passwordOk) {
        setImportError('Неверный пароль профиля');
        return;
      }

      const proceedIntegrity = await confirmSignedBackupRestore(importPreview);
      if (!proceedIntegrity) return;

      const ok = window.confirm(
        'Заменить все текущие данные содержимым резервной копии?\n\n' +
          'Журнал, портфель, spot-покупки и кошельки будут перезаписаны. Это действие нельзя отменить.',
      );
      if (!ok) return;

      const restored = applyAppDataBackup(importPreview);
      onRestore(restored);
      onClose();
    } finally {
      setRestoreBusy(false);
    }
  }

  const previewSummary = importPreview ? summarizeBackup(importPreview) : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-ink-950/85 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex max-h-[min(92vh,820px)] w-full max-w-3xl flex-col rounded-xl border border-ink-700 bg-ink-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-ink-800 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Database size={18} className="text-accent" />
              <h2 className="text-base font-semibold text-ink-100">Данные и хранение</h2>
            </div>
            <p className="mt-1 text-xs text-ink-500">
              Всё хранится локально на вашем компьютере — никуда не отправляется
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-800 hover:text-ink-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-ink-200">
              <HardDrive size={15} className="text-accent" />
              Сейчас в приложении
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-ink-500">Сделок</dt>
                <dd className="font-medium text-ink-100">{currentSummary.trades}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Записей портфеля</dt>
                <dd className="font-medium text-ink-100">{currentSummary.holdings}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Spot-покупок</dt>
                <dd className="font-medium text-ink-100">{currentSummary.spotPurchases}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">WhiteBird</dt>
                <dd className="font-medium text-ink-100">{currentSummary.whiteBirdEntries}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">HL-кошельков</dt>
                <dd className="font-medium text-ink-100">{currentSummary.hyperWallets}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">AAVE-кошельков</dt>
                <dd className="font-medium text-ink-100">{currentSummary.aaveWallets}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Aster API</dt>
                <dd className="font-medium text-ink-100">
                  {currentSummary.hasAster ? 'настроен' : 'нет'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Мест хранения</dt>
                <dd className="font-medium text-ink-100">{currentSummary.storageLocations}</dd>
              </div>
            </dl>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-medium text-ink-200">Файлы на диске</h3>
            <ul className="space-y-2">
              {FILE_STORAGE_LOCATIONS.map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-2.5"
                >
                  <p className="text-sm font-medium text-ink-100">{item.label}</p>
                  <p className="mt-0.5 font-mono text-xs text-accent">{item.path}</p>
                  <p className="mt-1 text-xs text-ink-500">{item.description}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-600">
              При активном профиле данные хранятся только в зашифрованном vault. Файлы на диске не
              создаются и удаляются при блокировке профиля.
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-medium text-ink-200">Браузер (localStorage)</h3>
            <ul className="space-y-2">
              {BROWSER_STORAGE_KEYS.map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-ink-100">{item.label}</p>
                    <code className="text-[11px] text-ink-500">{item.path}</code>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">{item.description}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-600">
              Профиль Chrome приложения:{' '}
              <span className="font-mono text-ink-500">{CHROME_PROFILE_HINT}</span>
            </p>
          </section>

          <section className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4">
            <div className="flex gap-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
              <p className="text-xs leading-relaxed text-ink-400">
                Резервная копия может содержать ключи Aster (только в памяти сессии). Экспорт
                подписывается ключом профиля. Для восстановления нужен пароль профиля.
              </p>
            </div>
          </section>

          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <h3 className="mb-3 text-sm font-medium text-ink-200">Резервная копия</h3>
            <p className="mb-3 text-xs leading-relaxed text-ink-500">
              При каждом закрытии приложения автоматически сохраняется зашифрованный backup
              (AES-GCM, ключ профиля) в{' '}
              <span className="font-mono text-ink-400">{autoBackupDirHint}</span> (хранится до 30
              последних файлов; при блокировке профиля папка очищается). Кнопка ниже сохраняет
              открытый JSON в ту же папку.
            </p>
            <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs text-ink-300">
              <input
                type="checkbox"
                checked={includeAttachments}
                onChange={(e) => setIncludeAttachments(e.target.checked)}
                className="rounded border-ink-600"
              />
              С вложениями (скриншоты сделок → data/trade-attachments/)
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleExport()}
                className="fluent-focus inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong disabled:opacity-50"
              >
                <Save size={15} />
                {exportBusy ? 'Сохранение…' : 'Сохранить backup'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-200 transition hover:bg-ink-800"
              >
                <Upload size={15} />
                Восстановить из файла
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </div>
            {exportMessage ? <p className="mt-2 text-xs text-success">{exportMessage}</p> : null}
            {exportError ? <p className="mt-2 text-xs text-danger">{exportError}</p> : null}

            {importError && <p className="mt-3 text-sm text-danger">{importError}</p>}

            {importPreview && previewSummary && (
              <div className="mt-4 rounded-lg border border-ink-700 bg-ink-900 p-3">
                <p className="text-sm font-medium text-ink-100">Файл резервной копии</p>
                <p className="mt-1 text-xs text-ink-500">
                  Создан: {formatBackupDate(importPreview.exportedAt)}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-ink-500">Сделок</dt>
                    <dd className="font-medium">{previewSummary.trades}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-500">Портфель</dt>
                    <dd className="font-medium">{previewSummary.holdings}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-500">Spot</dt>
                    <dd className="font-medium">{previewSummary.spotPurchases}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-500">Aster</dt>
                    <dd className="font-medium">{previewSummary.hasAster ? 'есть' : 'нет'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-500">Вложений</dt>
                    <dd className="font-medium">{previewSummary.tradeAttachments}</dd>
                  </div>
                </dl>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs font-medium text-ink-400">
                    Пароль профиля
                  </span>
                  <input
                    type="password"
                    value={restorePassword}
                    onChange={(e) => setRestorePassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
                    placeholder="Нужен для подтверждения восстановления"
                  />
                </label>
                <button
                  type="button"
                  disabled={restoreBusy || !restorePassword.trim()}
                  onClick={() => void handleImportConfirm()}
                  className="fluent-focus mt-4 rounded-lg border border-danger/40 px-4 py-2 text-sm font-medium text-danger transition hover:bg-danger/10 disabled:opacity-50"
                >
                  {restoreBusy ? 'Проверка…' : 'Заменить текущие данные'}
                </button>
              </div>
            )}
          </section>
        </div>

        <div className="shrink-0 border-t border-ink-800 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg bg-ink-800 px-5 py-2.5 text-sm font-medium text-ink-200 transition hover:bg-ink-700"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
