import { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus } from 'lucide-react';
import {
  STORAGE_TYPE_LABELS,
  normalizeStorageLocationType,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import {
  addSavedStorageLocation,
  loadSavedStorageLocations,
  supportsCustomStorageLocations,
  type SavedStorageLocation,
} from '@/useSavedStorageLocations';
import {
  SPOT_TRANSFER_CUSTOM_SENTINEL,
  buildSpotTransferPlaceSelectGroups,
} from '@/spotTransferPlaces';
import { formatSpotAmount, type SpotPurchase } from '@/spotTypes';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  storageType: StorageLocationType;
  storageLabel: string;
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  asset: string;
  role: 'from' | 'to';
  onStorageTypeChange: (type: StorageLocationType) => void;
  onStorageLabelChange: (label: string) => void;
  disabled?: boolean;
  excludeTransferPairId?: string;
};

const STORAGE_TYPES = Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[];

function labelInGroups(
  label: string,
  groups: ReturnType<typeof buildSpotTransferPlaceSelectGroups>,
): boolean {
  const key = label.trim().toLowerCase();
  if (!key) return false;
  return (
    groups.withBalance.some((o) => o.label.toLowerCase() === key) ||
    groups.portfolio.some((o) => o.label.toLowerCase() === key) ||
    groups.others.some((o) => o.label.toLowerCase() === key)
  );
}

export default function SpotStorageLocationPicker({
  storageType,
  storageLabel,
  holdings,
  spotPurchases,
  asset,
  role,
  onStorageTypeChange,
  onStorageLabelChange,
  disabled,
  excludeTransferPairId,
}: Props) {
  const { t } = usePreferences();
  const [savedLocations, setSavedLocations] = useState<SavedStorageLocation[]>(() =>
    loadSavedStorageLocations(),
  );
  const [showOthers, setShowOthers] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customDraft, setCustomDraft] = useState('');

  const groups = useMemo(
    () =>
      buildSpotTransferPlaceSelectGroups({
        storageType,
        holdings,
        purchases: spotPurchases,
        saved: savedLocations,
        role,
        asset,
        selectedLabel: storageLabel,
        excludeTransferPairId,
      }),
    [
      storageType,
      holdings,
      spotPurchases,
      savedLocations,
      role,
      asset,
      storageLabel,
      excludeTransferPairId,
    ],
  );

  const knownLabel = labelInGroups(storageLabel, groups);

  useEffect(() => {
    if (role !== 'from' || !storageLabel.trim()) return;
    const key = storageLabel.trim().toLowerCase();
    const inPrimary = groups.withBalance.some((o) => o.label.toLowerCase() === key);
    if (!inPrimary && groups.others.some((o) => o.label.toLowerCase() === key)) {
      setShowOthers(true);
    }
  }, [role, storageLabel, groups.withBalance, groups.others]);

  useEffect(() => {
    if (customMode) return;
    if (storageLabel.trim() && !knownLabel) {
      setCustomMode(true);
      setCustomDraft(storageLabel);
    }
  }, [storageLabel, knownLabel, customMode]);

  const canSaveCustom = supportsCustomStorageLocations(storageType);

  function formatItemLabel(
    label: string,
    availableAmount?: number,
  ): string {
    if (
      role === 'from' &&
      availableAmount != null &&
      availableAmount > 0
    ) {
      return t('spotScreen.transferPlaceWithAmount', {
        place: label,
        amount: formatSpotAmount(availableAmount),
      });
    }
    return label;
  }

  function handleCreateLocation() {
    const label = customDraft.trim() || storageLabel.trim();
    if (!label || !canSaveCustom) return;
    const next = addSavedStorageLocation(label, storageType);
    setSavedLocations(next);
    onStorageLabelChange(label);
    setCustomDraft('');
    setCustomMode(false);
  }

  const selectValue = (() => {
    if (customMode) return SPOT_TRANSFER_CUSTOM_SENTINEL;
    if (knownLabel) return storageLabel;
    return '';
  })();

  function handleSelectChange(raw: string) {
    if (raw === SPOT_TRANSFER_CUSTOM_SENTINEL) {
      setCustomMode(true);
      setCustomDraft(storageLabel.trim());
      return;
    }
    setCustomMode(false);
    setCustomDraft('');
    onStorageLabelChange(raw);
  }

  const renderOptions = () => {
    const nodes: React.ReactNode[] = [];

    if (role === 'from') {
      for (const opt of groups.withBalance) {
        nodes.push(
          <option key={`bal:${opt.label}`} value={opt.label} title={opt.label}>
            {formatItemLabel(opt.label, opt.availableAmount)}
          </option>,
        );
      }
      if (showOthers && groups.others.length > 0) {
        nodes.push(
          <optgroup key="others" label={t('spotScreen.transferPlaceGroupOthers')}>
            {groups.others.map((opt) => (
              <option key={`oth:${opt.label}`} value={opt.label} title={opt.label}>
                {opt.label}
              </option>
            ))}
          </optgroup>,
        );
      }
    } else {
      if (groups.portfolio.length > 0) {
        nodes.push(
          <optgroup key="portfolio" label={t('spotScreen.transferPlaceGroupPortfolio')}>
            {groups.portfolio.map((opt) => (
              <option key={`pf:${opt.label}`} value={opt.label} title={opt.label}>
                {opt.label}
              </option>
            ))}
          </optgroup>,
        );
      }
      if (groups.others.length > 0) {
        nodes.push(
          <optgroup key="others" label={t('spotScreen.transferPlaceGroupOthers')}>
            {groups.others.map((opt) => (
              <option key={`oth:${opt.label}`} value={opt.label} title={opt.label}>
                {opt.label}
              </option>
            ))}
          </optgroup>,
        );
      }
    }

    return nodes;
  };

  return (
    <div className="min-w-0 space-y-2">
      <select
        className="w-full min-w-0 max-w-full truncate rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm"
        value={storageType}
        disabled={disabled}
        onChange={(e) =>
          onStorageTypeChange(normalizeStorageLocationType(e.target.value as StorageLocationType))
        }
      >
        {STORAGE_TYPES.map((type) => (
          <option key={type} value={type}>
            {STORAGE_TYPE_LABELS[type]}
          </option>
        ))}
      </select>

      <select
        className="w-full min-w-0 max-w-full truncate rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm"
        value={selectValue}
        disabled={disabled}
        onChange={(e) => handleSelectChange(e.target.value)}
      >
        <option value="">—</option>
        {renderOptions()}
        <option value={SPOT_TRANSFER_CUSTOM_SENTINEL}>
          {t('spotScreen.transferPlaceCustomName')}
        </option>
      </select>

      {role === 'from' && !showOthers && groups.others.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          className="text-left text-xs text-accent hover:underline"
          onClick={() => setShowOthers(true)}
        >
          {t('spotScreen.transferPlaceShowOthers')}
        </button>
      )}

      {customMode && (
        <div className="flex min-w-0 gap-2">
          <input
            className="min-w-0 flex-1 truncate rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm"
            value={customDraft}
            disabled={disabled}
            onChange={(e) => {
              const v = e.target.value;
              setCustomDraft(v);
              onStorageLabelChange(v);
            }}
            placeholder={t('spotScreen.colPlace')}
          />
          {canSaveCustom && (
            <button
              type="button"
              disabled={disabled || !customDraft.trim()}
              onClick={handleCreateLocation}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-accent/40"
              title={t('spotScreen.transferCreatePlace')}
            >
              <BookmarkPlus size={14} />
              {t('spotScreen.transferCreatePlace')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}