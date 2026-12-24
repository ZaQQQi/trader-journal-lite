import { describe, expect, it, vi } from 'vitest';
import {
  ASTER_RENDERER_SEQ_MIN,
  ASTER_RENDERER_SEQ_MAX,
  ASTER_SERVER_SEQ_MIN,
  ASTER_SERVER_SEQ_MAX,
  createAsterNonceAllocator,
  isAsterNonceUsed,
  withAsterAccountQueue,
} from '@/asterNonce';

describe('Aster nonce allocation', () => {
  it('is strictly monotonic for 10,000 calls in one millisecond', () => {
    const allocator = createAsterNonceAllocator('renderer', () => 0);
    let previous = 0n;
    for (let i = 0; i < 10_000; i += 1) {
      const current = BigInt(allocator(1_748_310_859_508));
      expect(current).toBeGreaterThan(previous);
      previous = current;
    }
  });

  it('uses last+1 after clock rollback', () => {
    const allocator = createAsterNonceAllocator('server', () => 0);
    const later = BigInt(allocator(1_748_310_859_508));
    const earlier = BigInt(allocator(1_748_310_800_000));
    expect(earlier).toBeGreaterThan(later);
  });

  it('server and renderer ranges do not overlap', () => {
    expect(ASTER_SERVER_SEQ_MIN).toBeGreaterThanOrEqual(0);
    expect(ASTER_SERVER_SEQ_MAX).toBeLessThan(ASTER_RENDERER_SEQ_MIN);
    expect(ASTER_RENDERER_SEQ_MAX).toBe(999_999);
  });

  it('recognizes only nonce-used -1000 responses', () => {
    expect(isAsterNonceUsed(400, JSON.stringify({ code: -1000, msg: 'Nonce used' }))).toBe(true);
    expect(isAsterNonceUsed(400, JSON.stringify({ code: -1000, msg: 'Signature check failed' }))).toBe(false);
    expect(isAsterNonceUsed(500, JSON.stringify({ code: -1000, msg: 'Nonce used' }))).toBe(false);
  });

  it('serializes same-account operations', async () => {
    let active = 0;
    let maxActive = 0;
    const operation = vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    });
    await Promise.all([
      withAsterAccountQueue('0xuser|0xsigner', operation),
      withAsterAccountQueue('0xuser|0xsigner', operation),
    ]);
    expect(operation).toHaveBeenCalledTimes(2);
    expect(maxActive).toBe(1);
  });
});
