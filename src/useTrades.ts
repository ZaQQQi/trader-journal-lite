import { useState, useCallback, useRef, useEffect } from 'react';
import { type Trade, type TradeInput, isTradeClosed } from '@/types';
import {
  loadTrades,
  loadTradesLocal,
  saveTrades,
  clearTradesStorage,
  flushTrades,
} from '@/storage';
import { usePreferences } from '@/PreferencesContext';
import { findMatchingOpenTrade, averageIntoOpenTrade } from '@/tradeAveraging';
import { deleteTradeAttachmentsRemote } from '@/tradeAttachmentStore';
import { LITE_MAX_TRADES } from '@/lite/liteConfig';

export function useTrades(storageReady: boolean) {
  const { t } = usePreferences();
  const [trades, setTrades] = useState<Trade[]>(() => loadTradesLocal());
  const tradesRef = useRef(trades);
  const skipSaveRef = useRef(true);

  tradesRef.current = trades;

  useEffect(() => {
    if (!storageReady) return;
    loadTrades().then((loaded) => {
      setTrades(loaded);
    });
  }, [storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    void saveTrades(trades);
  }, [trades, storageReady]);

  const handleSave = useCallback(
    (data: TradeInput, id?: string) => {
      if (id) {
        setTrades((ts) => ts.map((t) => (t.id === id ? { ...t, ...data } : t)));
      } else {
        setTrades((ts) => {
          const match = findMatchingOpenTrade(ts, data);
          if (match) {
            return ts.map((t) => (t.id === match.id ? averageIntoOpenTrade(t, data) : t));
          }
          if (ts.length >= LITE_MAX_TRADES) {
            window.alert(t('lite.limits.trades', { max: LITE_MAX_TRADES }));
            return ts;
          }
          return [{ ...data, id: crypto.randomUUID() }, ...ts];
        });
      }
    },
    [t],
  );

  const handleDelete = useCallback((id: string) => {
    setTrades((ts) => {
      const victim = ts.find((tr) => tr.id === id);
      const fileIds = victim?.attachments?.map((a) => a.id) ?? [];
      if (fileIds.length) void deleteTradeAttachmentsRemote(fileIds);
      return ts.filter((tr) => tr.id !== id);
    });
  }, []);

  const handleClearClosed = useCallback(() => {
    const closedCount = trades.filter(isTradeClosed).length;
    if (closedCount === 0) return;
    if (!window.confirm(t('tradeTable.clearClosedConfirm', { n: closedCount }))) return;
    setTrades((ts) => {
      const closed = ts.filter(isTradeClosed);
      const fileIds = closed.flatMap((tr) => tr.attachments?.map((a) => a.id) ?? []);
      if (fileIds.length) void deleteTradeAttachmentsRemote(fileIds);
      return ts.filter((tr) => !isTradeClosed(tr));
    });
  }, [trades, t]);

  const handleClearJournal = useCallback(() => {
    if (trades.length === 0) return;
    if (!window.confirm(t('journal.clearConfirm'))) return;
    const fileIds = trades.flatMap((tr) => tr.attachments?.map((a) => a.id) ?? []);
    if (fileIds.length) void deleteTradeAttachmentsRemote(fileIds);
    void clearTradesStorage();
    setTrades([]);
  }, [trades, t]);

  const handleImport = useCallback(
    (imported: Trade[]) => {
      setTrades((ts) => {
        const room = LITE_MAX_TRADES - ts.length;
        if (room <= 0) {
          window.alert(t('lite.limits.trades', { max: LITE_MAX_TRADES }));
          return ts;
        }
        if (imported.length > room) {
          window.alert(t('lite.limits.tradesImport', { max: LITE_MAX_TRADES, room }));
          return [...imported.slice(0, room), ...ts];
        }
        return [...imported, ...ts];
      });
    },
    [t],
  );

  const flush = useCallback(() => {
    flushTrades(tradesRef.current);
  }, []);

  return {
    trades,
    setTrades,
    tradesRef,
    handleSave,
    handleDelete,
    handleClearClosed,
    handleClearJournal,
    handleImport,
    flush,
  };
}
