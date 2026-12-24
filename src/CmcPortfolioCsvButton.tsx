import { useRef, useState } from 'react';
import { Upload, FileDown, X } from 'lucide-react';
import {
  parseCmcPortfolioCsv,
  downloadCmcPortfolioCsv,
  type CmcPortfolioImportResult,
} from '@/cmcPortfolioImport';
import { type CryptoHolding } from '@/portfolioTypes';

type Props = {
  holdings: CryptoHolding[];
  onImport: (holdings: CryptoHolding[]) => void;
};

export default function CmcPortfolioCsvButton({ holdings, onImport }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<CmcPortfolioImportResult | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCmcPortfolioCsv(String(reader.result ?? ''), { fileName: file.name });
      setResult(parsed);
      if (parsed.holdings.length > 0) onImport(parsed.holdings);
    };
    reader.readAsText(file, 'UTF-8');
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleFile}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm font-medium text-ink-300 transition hover:bg-ink-800"
        title="Импорт CSV из CoinMarketCap"
      >
        <Upload size={16} />
        <span className="hidden sm:inline">Импорт CMC</span>
      </button>

      <button
        type="button"
        onClick={() => downloadCmcPortfolioCsv(holdings)}
        disabled={holdings.length === 0}
        title="Экспорт в CSV CoinMarketCap"
        className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-400 transition hover:bg-ink-800 hover:text-ink-200 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <FileDown size={16} />
        <span className="hidden sm:inline">Экспорт CMC</span>
      </button>

      {result && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-ink-950/85"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setResult(null);
          }}
        >
          <div
            className="relative mx-4 w-full max-w-md rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Импорт CoinMarketCap</h3>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="text-ink-400 hover:text-ink-100"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mb-3 text-sm text-ink-300">
              Импортировано:{' '}
              <span className="font-semibold text-success">{result.holdings.length}</span>
              {result.storageLabel && (
                <>
                  {' '}
                  · Биржа: <span className="font-medium text-ink-200">{result.storageLabel}</span>
                </>
              )}
              {result.skipped > 0 && (
                <>
                  {' '}
                  · Пропущено: <span className="text-warning">{result.skipped}</span>
                </>
              )}
            </p>

            {result.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-ink-800 bg-ink-850 p-3">
                <p className="mb-2 text-xs font-medium text-ink-500">Замечания:</p>
                <ul className="space-y-1 text-xs text-ink-400">
                  {result.errors.slice(0, 20).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {result.errors.length > 20 && <li>…и ещё {result.errors.length - 20}</li>}
                </ul>
              </div>
            )}

            {result.holdings.length === 0 && (
              <div className="space-y-2 text-sm text-danger">
                <p>Не удалось импортировать портфель. Проверьте формат CSV CoinMarketCap.</p>
                {result.detectedHeaders && result.detectedHeaders.length > 0 && (
                  <p className="text-xs text-ink-500">
                    Колонки в файле: {result.detectedHeaders.join(', ')}
                  </p>
                )}
                <p className="text-xs text-ink-500">
                  Ожидается экспорт транзакций (Date, Token, Type, Amount), обзор портфеля CMC
                  (Name, Amount — файл вида «Биржа_with_portfolio_overview.csv») или таблица Symbol
                  + Quantity.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setResult(null)}
              className="mt-4 w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
