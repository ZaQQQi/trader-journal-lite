import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getVersion: () => 'test-version' } }));

import { buildMainHeartbeatPayload, shouldStartMainHeartbeat } from './mainHeartbeat.ts';

describe('main heartbeat', () => {
  it('builds the stable heartbeat payload', () => {
    const payload = buildMainHeartbeatPayload(20_000, 10_000, 55, '3.4.38');
    expect(payload).toEqual({
      schema: 1,
      pid: 55,
      version: '3.4.38',
      startedAt: new Date(10_000).toISOString(),
      ts: new Date(20_000).toISOString(),
      uptimeSec: 10,
      eventLoopLagMs: { p50: 0, p99: 0, max: 0 },
    });
  });

  it('does not start heartbeat writes in CLI mode or without the lock', () => {
    expect(shouldStartMainHeartbeat(false, true)).toBe(false);
    expect(shouldStartMainHeartbeat(true, false)).toBe(false);
    expect(shouldStartMainHeartbeat(true, true)).toBe(true);
  });
});
