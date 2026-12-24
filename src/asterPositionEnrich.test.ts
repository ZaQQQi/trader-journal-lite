import { describe, expect, it, vi, beforeEach } from 'vitest';

const FAKE_USER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const FAKE_SIGNER = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FAKE_KEY = `0x${'11'.repeat(32)}`;

describe('loadAsterLivePositions (signed-first)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('uses signed positionRisk entry/margin/funding and overlays public mark', async () => {
    vi.doMock('@/asterApi', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/asterApi')>();
      return {
        ...actual,
        isValidAsterCredentials: () => true,
        fetchAsterPositionRisk: vi.fn(async () => [
          {
            symbol: 'INTCUSDT',
            positionAmt: '3.12',
            entryPrice: '90.67349',
            markPrice: '65.5',
            unRealizedProfit: '-70',
            liquidationPrice: '0',
            leverage: '2',
            isolatedMargin: '0',
            marginType: 'cross',
            positionSide: 'LONG',
            updateTime: Date.now(),
            breakEvenPrice: '90.69',
            positionInitialMargin: '102.96',
            notional: String(3.12 * 65.99873),
          },
        ]),
        fetchAsterFundingSince: vi.fn(async () => -1.25),
      };
    });
    vi.doMock('@/asterTapi', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/asterTapi')>();
      return {
        ...actual,
        fetchAsterPublicBalance: vi.fn(async () => ({
          address: FAKE_USER,
          accountPrivacy: 'disabled',
          perpWalletUsd: 100,
          positions: [
            {
              asset: 'INTC',
              side: 'long' as const,
              size: 3.12,
              entryPrice: 0,
              unrealizedPnl: -76.98,
              symbol: 'INTCUSDT',
              markPrice: 65.99873,
              walletAddress: FAKE_USER,
            },
          ],
        })),
      };
    });

    const { loadAsterLivePositions } = await import('@/asterPositionEnrich');
    const result = await loadAsterLivePositions({
      walletAddress: FAKE_USER,
      creds: { user: FAKE_USER, signer: FAKE_SIGNER, privateKey: FAKE_KEY },
    });

    expect(result.source).toBe('signed');
    expect(result.signedError).toBeNull();
    expect(result.positions).toHaveLength(1);
    expect(result.positions[0]?.entryPrice).toBeCloseTo(90.67349, 4);
    expect(result.positions[0]?.markPrice).toBeCloseTo(65.99873, 4);
    expect(result.positions[0]?.marginUsed).toBeCloseTo(102.96, 1);
    expect(result.positions[0]?.marginType).toBe('cross');
    expect(result.positions[0]?.leverage).toBe(2);
    expect(result.positions[0]?.fundingKnown).toBe(true);
    expect(result.positions[0]?.fundingSinceOpen).toBeCloseTo(-1.25);
    expect(result.positions[0]?.liquidationPrice).toBeUndefined();
  });

  it('returns signedError and empty positions when positionRisk fails (no entry=$0 fallback)', async () => {
    vi.doMock('@/asterApi', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/asterApi')>();
      return {
        ...actual,
        isValidAsterCredentials: () => true,
        fetchAsterPositionRisk: vi.fn(async () => {
          throw new Error('Aster API /fapi/v3/positionRisk: 401 — rejected');
        }),
        fetchAsterFundingSince: vi.fn(),
      };
    });

    const { loadAsterLivePositions, sanitizeAsterApiError } = await import(
      '@/asterPositionEnrich'
    );
    const result = await loadAsterLivePositions({
      walletAddress: FAKE_USER,
      creds: { user: FAKE_USER, signer: FAKE_SIGNER, privateKey: FAKE_KEY },
    });
    expect(result.source).toBe('none');
    expect(result.positions).toEqual([]);
    expect(result.signedError).toMatch(/Aster API/);
    expect(result.signedError).not.toMatch(/0x11/);
    expect(sanitizeAsterApiError(new Error('sig=abc privateKey=0xdead'))).not.toMatch(/dead/);
  });

  it('public-only mode keeps entry 0 from tapi without inventing mark as entry', async () => {
    vi.doMock('@/asterApi', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/asterApi')>();
      return {
        ...actual,
        isValidAsterCredentials: () => false,
        fetchAsterPositionRisk: vi.fn(async () => {
          throw new Error('should not call signed');
        }),
      };
    });
    vi.doMock('@/asterTapi', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/asterTapi')>();
      return {
        ...actual,
        fetchAsterPublicBalance: vi.fn(async () => ({
          address: FAKE_USER,
          accountPrivacy: 'disabled',
          perpWalletUsd: 100,
          positions: [
            {
              asset: 'INTC',
              side: 'long' as const,
              size: 3.12,
              entryPrice: 0,
              unrealizedPnl: -76.98,
              symbol: 'INTCUSDT',
              markPrice: 65.99873,
              walletAddress: FAKE_USER,
            },
          ],
        })),
      };
    });

    const { loadAsterLivePositions } = await import('@/asterPositionEnrich');
    const result = await loadAsterLivePositions({
      walletAddress: FAKE_USER,
      creds: { user: FAKE_USER, signer: '', privateKey: '' },
    });
    expect(result.source).toBe('public');
    expect(result.positions[0]?.entryPrice).toBe(0);
    expect(result.positions[0]?.markPrice).toBeCloseTo(65.99873);
  });
});
