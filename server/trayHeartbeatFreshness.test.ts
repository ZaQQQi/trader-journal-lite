/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

/** Mirrors start-journal-tray.ps1 $hbFresh rule (180s throttle tolerance). */
function isTrayHeartbeatFresh(hb: { active?: boolean; ageMs?: number | null } | null): boolean {
  if (!hb || !hb.active || hb.ageMs == null) return false;
  return Number(hb.ageMs) < 180_000;
}

/**
 * Mirrors start-journal-tray.ps1 keepAlive:
 *   keepAlive = windowOpen || hbFreshKeep
 * User rule: windowOpen || hbFresh. PID is auxiliary.
 * When neither window nor chrome PID: only during handoffTicks (PID migrate)
 * does ageMs < 8s count — otherwise foreign tabs must not keep the tray forever.
 */
function shouldTrayKeepAlive(opts: {
  windowOpen: boolean;
  chromeAlive?: boolean;
  handoffTicks?: number;
  hb: { active?: boolean; ageMs?: number | null } | null;
}): boolean {
  const hbFresh = isTrayHeartbeatFresh(opts.hb);
  const chromeAlive = opts.chromeAlive === true;
  const handoff = (opts.handoffTicks ?? 0) > 0;
  let hbFreshKeep = false;
  if (opts.windowOpen || chromeAlive) {
    hbFreshKeep = hbFresh;
  } else if (handoff) {
    hbFreshKeep = Boolean(
      opts.hb && opts.hb.active && opts.hb.ageMs != null && Number(opts.hb.ageMs) < 8_000,
    );
  }
  return opts.windowOpen || hbFreshKeep;
}

describe('tray heartbeat freshness', () => {
  it('treats fresh active heartbeat as alive', () => {
    expect(isTrayHeartbeatFresh({ active: true, ageMs: 0 })).toBe(true);
    expect(isTrayHeartbeatFresh({ active: true, ageMs: 120_000 })).toBe(true);
  });

  it('treats stale or inactive heartbeat as dead', () => {
    expect(isTrayHeartbeatFresh(null)).toBe(false);
    expect(isTrayHeartbeatFresh({ active: false, ageMs: 0 })).toBe(false);
    expect(isTrayHeartbeatFresh({ active: true, ageMs: null })).toBe(false);
    expect(isTrayHeartbeatFresh({ active: true, ageMs: 180_000 })).toBe(false);
    expect(isTrayHeartbeatFresh({ active: true, ageMs: 200_000 })).toBe(false);
  });
});

describe('tray keepAlive', () => {
  it('stays alive on fresh hb without chrome PID during handoff (lost launch pid)', () => {
    expect(
      shouldTrayKeepAlive({
        windowOpen: false,
        chromeAlive: false,
        handoffTicks: 8,
        hb: { active: true, ageMs: 500 },
      }),
    ).toBe(true);
  });

  it('stays alive when journal window is open even if hb is null', () => {
    expect(shouldTrayKeepAlive({ windowOpen: true, chromeAlive: false, hb: null })).toBe(true);
  });

  it('stays alive on loose hbFresh when chrome PID still known', () => {
    expect(
      shouldTrayKeepAlive({
        windowOpen: false,
        chromeAlive: true,
        hb: { active: true, ageMs: 60_000 },
      }),
    ).toBe(true);
  });

  it('exits when no window and heartbeat older than threshold', () => {
    expect(
      shouldTrayKeepAlive({
        windowOpen: false,
        chromeAlive: false,
        handoffTicks: 8,
        hb: { active: true, ageMs: 200_000 },
      }),
    ).toBe(false);
    expect(
      shouldTrayKeepAlive({
        windowOpen: false,
        chromeAlive: false,
        handoffTicks: 0,
        hb: { active: true, ageMs: 500 },
      }),
    ).toBe(false);
  });
});
