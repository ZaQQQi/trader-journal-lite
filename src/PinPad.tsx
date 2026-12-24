import { useEffect, useRef, useState } from 'react';
import { Delete } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  MAX_PIN_LENGTH,
  PIN_LENGTH,
  isUnlockPin,
  type UnlockPinLength,
} from '@/pinFormat';

type Props = {
  title: string;
  subtitle?: string;
  error?: string | null;
  busy?: boolean;
  /** Stored length. Null = unknown (4/6/8) after sync/install without pinLength. */
  pinLength?: UnlockPinLength | null;
  onComplete: (pin: string) => void;
  onUsePassword?: () => void;
  usePasswordLabel?: string;
};

export default function PinPad({
  title,
  subtitle,
  error,
  busy = false,
  pinLength = PIN_LENGTH,
  onComplete,
  onUsePassword,
  usePasswordLabel = 'Войти по паролю',
}: Props) {
  const { t } = usePreferences();
  const knownLength = pinLength != null;
  const maxLength = knownLength ? pinLength : MAX_PIN_LENGTH;
  const [digits, setDigits] = useState('');
  const slotCount = knownLength
    ? pinLength
    : digits.length <= 4
      ? 4
      : digits.length <= 6
        ? 6
        : 8;
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  const submitLockRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    submitLockRef.current = false;
  }, [error]);

  function canSubmit(pin: string): boolean {
    if (knownLength) return pin.length === pinLength;
    return isUnlockPin(pin);
  }

  function shouldAutoSubmit(pin: string): boolean {
    if (knownLength) return pin.length === pinLength;
    return pin.length === 6 || pin.length === MAX_PIN_LENGTH;
  }

  function submitPin(pin: string) {
    if (busy || submitLockRef.current || !canSubmit(pin)) return;
    submitLockRef.current = true;
    queueMicrotask(() => onCompleteRef.current(pin));
  }

  function applyDigits(next: string) {
    const normalized = next.replace(/\D/g, '').slice(0, maxLength);
    setDigits(normalized);
    if (shouldAutoSubmit(normalized)) submitPin(normalized);
  }

  function applyDigitKey(key: string) {
    setDigits((prev) => {
      if (prev.length >= maxLength) return prev;
      const next = prev + key;
      if (shouldAutoSubmit(next)) submitPin(next);
      return next;
    });
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (error) {
      setDigits('');
      inputRef.current?.focus();
    }
  }, [error]);

  useEffect(() => {
    if (!busy) {
      submitLockRef.current = false;
      inputRef.current?.focus();
    }
  }, [busy]);

  function applyBackspaceKey() {
    submitLockRef.current = false;
    setDigits((prev) => prev.slice(0, -1));
  }

  const applyDigitKeyRef = useRef(applyDigitKey);
  const applyBackspaceKeyRef = useRef(applyBackspaceKey);
  const submitPinRef = useRef(submitPin);
  const digitsRef = useRef(digits);
  applyDigitKeyRef.current = applyDigitKey;
  applyBackspaceKeyRef.current = applyBackspaceKey;
  submitPinRef.current = submitPin;
  digitsRef.current = digits;

  function shouldIgnoreKeyboardEvent(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target === inputRef.current) return true;
    if (rootRef.current?.contains(target)) return false;
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target.isContentEditable
    );
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy || shouldIgnoreKeyboardEvent(e.target)) return;

      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        applyDigitKeyRef.current(e.key);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        submitPinRef.current(digitsRef.current);
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        applyBackspaceKeyRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, pinLength]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (busy) return;

    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      applyDigitKey(e.key);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      submitPin(digits);
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      applyBackspaceKey();
    }
  }

  function pressDigit(d: string) {
    if (busy) return;
    applyDigitKey(d);
  }

  function backspace() {
    if (busy) return;
    setDigits((prev) => prev.slice(0, -1));
    inputRef.current?.focus();
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

  return (
    <div ref={rootRef} className="space-y-4" data-pin-pad>
      <div className="text-center">
        <h2 className="text-base font-semibold text-ink-100">{title}</h2>
        {subtitle && <p className="mt-1 text-xs text-ink-500">{subtitle}</p>}
      </div>

      <label className="sr-only">
        PIN
        <input
          ref={inputRef}
          type="tel"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={maxLength}
          value={digits}
          disabled={busy}
          onChange={(e) => applyDigits(e.target.value)}
          onKeyDown={handleInputKeyDown}
          className="sr-only"
          aria-label="PIN"
        />
      </label>

      <div
        className={`flex justify-center ${slotCount >= 8 ? 'gap-1.5' : 'gap-2'}`}
        aria-hidden="true"
        onClick={() => inputRef.current?.focus()}
      >
        {Array.from({ length: slotCount }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 w-2.5 rounded-full border transition ${
              digits.length > i ? 'border-accent bg-accent' : 'border-ink-600 bg-transparent'
            }`}
          />
        ))}
      </div>

      <p className="text-center text-[11px] text-ink-600">{t('auth.pinKeyboardHint')}</p>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-3 gap-2">
        {keys.map((key, idx) => {
          if (key === '') {
            return <div key={`spacer-${idx}`} />;
          }
          if (key === 'del') {
            return (
              <button
                key="del"
                type="button"
                disabled={busy || digits.length === 0}
                onPointerDown={(e) => {
                  e.preventDefault();
                  backspace();
                }}
                className="fluent-focus flex h-12 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-ink-700 bg-ink-900 text-ink-300 transition hover:bg-ink-800 active:bg-ink-700 disabled:opacity-40"
                aria-label="Удалить"
              >
                <Delete size={18} />
              </button>
            );
          }
          return (
            <button
              key={key}
              type="button"
              disabled={busy}
              onPointerDown={(e) => {
                e.preventDefault();
                pressDigit(key);
              }}
              className="fluent-focus h-12 cursor-pointer touch-manipulation rounded-lg border border-ink-700 bg-ink-900 text-lg font-medium text-ink-100 transition hover:bg-ink-800 active:bg-ink-700 disabled:opacity-40"
            >
              {key}
            </button>
          );
        })}
      </div>

      {!knownLength && digits.length === 4 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => submitPin(digits)}
          className="fluent-focus w-full rounded-lg border border-ink-700 py-2 text-sm text-ink-200 transition hover:border-accent/30 hover:text-ink-100"
        >
          {t('auth.signIn')}
        </button>
      )}

      {onUsePassword && (
        <button
          type="button"
          onClick={onUsePassword}
          className="fluent-focus w-full text-center text-xs text-ink-500 transition hover:text-accent"
        >
          {usePasswordLabel}
        </button>
      )}
    </div>
  );
}
