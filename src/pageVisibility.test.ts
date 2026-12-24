import { afterEach, describe, expect, it } from 'vitest';
import { isDocumentVisible } from '@/pageVisibility';

describe('isDocumentVisible', () => {
  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('reflects document.visibilityState', () => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    expect(isDocumentVisible()).toBe(false);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    expect(isDocumentVisible()).toBe(true);
  });
});