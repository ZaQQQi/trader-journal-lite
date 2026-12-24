import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPollTaskCountForTests,
  registerPollTask,
  resetPollSchedulerForTests,
} from '@/pollScheduler';

describe('pollScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetPollSchedulerForTests();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  afterEach(() => {
    resetPollSchedulerForTests();
    vi.useRealTimers();
  });

  it('runs registered task after interval', () => {
    const callback = vi.fn();
    registerPollTask({ intervalMs: 3000, callback });

    vi.advanceTimersByTime(2999);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('unregisters task on cleanup', () => {
    const callback = vi.fn();
    const unregister = registerPollTask({ intervalMs: 1000, callback });
    expect(getPollTaskCountForTests()).toBe(1);
    unregister();
    expect(getPollTaskCountForTests()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();
  });

  it('does not tick while document is hidden', () => {
    const callback = vi.fn();
    registerPollTask({ intervalMs: 1000, callback });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    vi.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();
  });

  it('runs once when becoming visible if interval elapsed while hidden', () => {
    const callback = vi.fn();
    registerPollTask({ intervalMs: 1000, callback, showDebounceMs: 0 });
    vi.advanceTimersByTime(500);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    vi.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not catch up on visible when interval not yet due', () => {
    const callback = vi.fn();
    registerPollTask({ intervalMs: 10_000, callback, showDebounceMs: 0 });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    vi.advanceTimersByTime(2000);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(callback).not.toHaveBeenCalled();
  });
});
