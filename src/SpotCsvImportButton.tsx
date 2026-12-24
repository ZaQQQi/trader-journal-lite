import { useRef } from 'react';
import { FileDown, Upload } from 'lucide-react';
import { downloadSpotCsvTemplate } from '@/spotImport';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  disabled?: boolean;
  onImport: (file: File) => void;
};

export default function SpotCsvImportButton({ disabled = false, onImport }: Props) {
  const { t } = usePreferences();
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => fileRef.current?.click()}
        className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
      >
        <Upload size={16} />
        <span className="hidden sm:inline">{t('spotScreen.importCsv')}</span>
      </button>
      <button
        type="button"
        onClick={downloadSpotCsvTemplate}
        title={t('spotScreen.downloadTemplate')}
        className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-400 transition hover:bg-ink-800 hover:text-ink-200"
      >
        <FileDown size={16} />
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImport(file);
          e.target.value = '';
        }}
      />
    </>
  );
}
