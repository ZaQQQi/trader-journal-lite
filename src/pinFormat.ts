/** Lengths allowed when unlocking (includes legacy 4-digit PINs). */
export const UNLOCK_PIN_LENGTHS = [4, 6, 8] as const;
export type UnlockPinLength = (typeof UNLOCK_PIN_LENGTHS)[number];

/** Lengths allowed for new / changed PINs (P1-2: min 6). */
export const PIN_LENGTHS = [6, 8] as const;
export type PinLength = (typeof PIN_LENGTHS)[number];

/** Default for new PINs. */
export const PIN_LENGTH: PinLength = 6;
/** Recommended length shown in UI. */
export const RECOMMENDED_PIN_LENGTH: PinLength = 8;
export const MAX_PIN_LENGTH: PinLength = 8;
export const LEGACY_SHORT_PIN_LENGTH = 4;

export function isPinLength(value: number): value is PinLength {
  return (PIN_LENGTHS as readonly number[]).includes(value);
}

export function isUnlockPinLength(value: number): value is UnlockPinLength {
  return (UNLOCK_PIN_LENGTHS as readonly number[]).includes(value);
}

export function parsePinLength(value: unknown, fallback: PinLength = PIN_LENGTH): PinLength {
  return typeof value === 'number' && isPinLength(value) ? value : fallback;
}

export function readStoredPinLength(value: unknown): PinLength | null {
  if (typeof value === 'number' && isPinLength(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (isPinLength(parsed)) return parsed;
  }
  return null;
}

/** Stored length for unlock UI (may be legacy 4). */
export function readStoredUnlockPinLength(value: unknown): UnlockPinLength | null {
  if (typeof value === 'number' && isUnlockPinLength(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (isUnlockPinLength(parsed)) return parsed;
  }
  return null;
}

/** New / changed PIN: 6 or 8 digits only. */
export function isValidPin(pin: string, expectedLength?: PinLength): boolean {
  if (expectedLength != null) {
    return new RegExp(`^\\d{${expectedLength}}$`).test(pin);
  }
  return PIN_LENGTHS.some((length) => new RegExp(`^\\d{${length}}$`).test(pin));
}

/** Unlock / current PIN: 4, 6, or 8 digits (legacy 4 still works). */
export function isUnlockPin(pin: string): boolean {
  return UNLOCK_PIN_LENGTHS.some((length) => new RegExp(`^\\d{${length}}$`).test(pin));
}

export function isLegacyShortPin(pin: string): boolean {
  return new RegExp(`^\\d{${LEGACY_SHORT_PIN_LENGTH}}$`).test(pin);
}
