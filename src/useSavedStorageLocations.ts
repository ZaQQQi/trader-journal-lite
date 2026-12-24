import { isStorageLocationType, type StorageLocationType } from '@/portfolioTypes';

export const SAVED_STORAGE_LOCATIONS_KEY = 'trade-journal:storage-locations:v1';

export type SavedStorageLocation = {
  id: string;
  label: string;
  storageType: StorageLocationType;
  createdAt: string;
};

function parseSavedLocations(raw: string): SavedStorageLocation[] {
  try {
    const parsed = JSON.parse(raw) as SavedStorageLocation[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        item.label.trim() &&
        isStorageLocationType(item.storageType),
    );
  } catch {
    return [];
  }
}

function persistSavedStorageLocations(items: SavedStorageLocation[]): void {
  localStorage.setItem(SAVED_STORAGE_LOCATIONS_KEY, JSON.stringify(items));
}

export function loadSavedStorageLocations(): SavedStorageLocation[] {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_LOCATIONS_KEY);
    if (!raw) return [];
    return parseSavedLocations(raw);
  } catch {
    return [];
  }
}

export function addSavedStorageLocation(
  label: string,
  storageType: StorageLocationType,
): SavedStorageLocation[] {
  const trimmed = label.trim();
  if (!trimmed) return loadSavedStorageLocations();

  const existing = loadSavedStorageLocations();
  const idx = existing.findIndex(
    (item) =>
      item.storageType === storageType && item.label.toLowerCase() === trimmed.toLowerCase(),
  );

  if (idx >= 0) {
    const next = [...existing];
    next[idx] = { ...next[idx], label: trimmed };
    persistSavedStorageLocations(next);
    return next;
  }

  const next = [
    {
      id: crypto.randomUUID(),
      label: trimmed,
      storageType,
      createdAt: new Date().toISOString(),
    },
    ...existing,
  ];
  persistSavedStorageLocations(next);
  return next;
}

export function removeSavedStorageLocation(id: string): SavedStorageLocation[] {
  const next = loadSavedStorageLocations().filter((item) => item.id !== id);
  persistSavedStorageLocations(next);
  return next;
}

export function savedLocationsForType(
  items: SavedStorageLocation[],
  storageType: StorageLocationType,
): SavedStorageLocation[] {
  return items.filter((item) => item.storageType === storageType);
}

export function supportsCustomStorageLocations(storageType: StorageLocationType): boolean {
  return (
    storageType === 'exchange' ||
    storageType === 'hot_wallet' ||
    storageType === 'cold_wallet' ||
    storageType === 'dex'
  );
}
