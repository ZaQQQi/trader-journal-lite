import { useCallback, useState, type MouseEvent } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '@/copyText';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  address: string;
  className?: string;
  /** Show short label next to icon */
  showLabel?: boolean;
  stopPropagation?: boolean;
};

export default function CopyAddressButton({
  address,
  className = '',
  showLabel = false,
  stopPropagation = true,
}: Props) {
  const { t } = usePreferences();
  const [copied, setCopied] = useState(false);

  const onCopy = useCallback(
    async (e: MouseEvent) => {
      if (stopPropagation) {
        e.preventDefault();
        e.stopPropagation();
      }
      const ok = await copyTextToClipboard(address);
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    },
    [address, stopPropagation],
  );

  if (!address.trim()) return null;

  return (
    <button
      type="button"
      onClick={(e) => void onCopy(e)}
      title={copied ? t('common.copied') : t('common.copyAddress')}
      className={`fluent-focus inline-flex items-center gap-1 rounded-md border border-ink-700 px-1.5 py-1 text-ink-400 transition hover:border-accent/40 hover:text-accent ${className}`}
    >
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
      {showLabel && (
        <span className="text-[11px]">{copied ? t('common.copied') : t('common.copy')}</span>
      )}
    </button>
  );
}
