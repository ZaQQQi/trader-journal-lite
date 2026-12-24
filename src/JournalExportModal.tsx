import { useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { downloadTradesCsv, type TradesCsvExportFilters } from '@/tradesExportCsv';
import { downloadTradesPdf } from '@/tradesExportPdf';

type Props = {
  onClose: () => void;
};

export default function JournalExportModal({ onClose }: Props) {
  const { trades } = useAppData();
  const { t } = usePreferences();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<'all' | 'open' | 'closed'>('all');
  const [includeAttachments, setIncludeAttachments] = useState(false);

  const filters: TradesCsvExportFilters = {
    from: from || null,
    to: to || null,
    status,
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-md sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="journal-export-modal"
        className="acrylic w-full max-w-md rounded-t-2xl border border-ink-700 p-5 sm:rounded-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{t('export.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-ink-400">
            {t('export.from')}
            <input
              data-testid="export-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-2 text-sm text-ink-100"
            />
          </label>
          <label className="block text-xs text-ink-400">
            {t('export.to')}
            <input
              data-testid="export-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-2 text-sm text-ink-100"
            />
          </label>
        </div>

        <label className="mt-3 block text-xs text-ink-400">
          {t('export.status')}
          <select
            data-testid="export-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as 'all' | 'open' | 'closed')}
            className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-2 text-sm text-ink-100"
          >
            <option value="all">{t('export.statusAll')}</option>
            <option value="open">{t('export.statusOpen')}</option>
            <option value="closed">{t('export.statusClosed')}</option>
          </select>
        </label>

        <label className="mt-3 flex items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            data-testid="export-include-attachments"
            checked={includeAttachments}
            onChange={(e) => setIncludeAttachments(e.target.checked)}
          />
          {t('export.includeAttachments')}
        </label>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-testid="export-csv-btn"
            onClick={() => {
              downloadTradesCsv(trades, filters, `trades-${from || 'all'}-${to || 'all'}.csv`);
              onClose();
            }}
            className="fluent-focus inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-ink-950"
          >
            <Download size={16} />
            {t('export.csv')}
          </button>
          <button
            type="button"
            data-testid="export-pdf-btn"
            onClick={() => {
              downloadTradesPdf(
                trades,
                { filters, includeAttachments },
                `report-${from || 'all'}-${to || 'all'}.pdf`,
              );
              onClose();
            }}
            className="fluent-focus inline-flex items-center justify-center gap-2 rounded-lg border border-ink-700 px-4 py-2.5 text-sm font-medium text-ink-100 hover:bg-ink-850"
          >
            <FileText size={16} />
            {t('export.pdf')}
          </button>
        </div>
      </div>
    </div>
  );
}
