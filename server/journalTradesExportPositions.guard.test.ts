import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  addresses: ['0x1111111111111111111111111111111111111111', '0x2222222222222222222222222222222222222222'],
  asterBalance: vi.fn(),
  credentials: vi.fn(() => null),
  signed: vi.fn(),
}));

vi.mock('./journalDigestWalletSources.ts', () => ({
  collectJournalDigestWalletAddresses: vi.fn(async () => ({
    addresses: mocks.addresses,
    sources: { fromTrades: 2, fromPending: 0, fromElectron: 0, fromLastKnown: 0 },
    walletsResolved: true,
  })),
}));
vi.mock('./asterPublicBalance.ts', () => ({
  fetchAsterTapiBalance: mocks.asterBalance,
}));
vi.mock('./asterCredentialsDisk.ts', () => ({
  loadAsterCredentialsFromDisk: mocks.credentials,
}));
vi.mock('./asterPositionRiskSigned.ts', () => ({
  fetchAsterPositionRiskSigned: mocks.signed,
  parseAsterPositionRiskForExport: vi.fn(() => []),
}));

import { fetchTradesExportLivePositions } from './journalTradesExportPositions.ts';

beforeEach(() => {
  mocks.addresses.splice(0, mocks.addresses.length,
    '0x1111111111111111111111111111111111111111',
    '0x2222222222222222222222222222222222222222');
  mocks.asterBalance.mockReset();
  mocks.credentials.mockReset();
  mocks.credentials.mockReturnValue(null);
  mocks.signed.mockReset();
});

describe('fetchTradesExportLivePositions source guard', () => {
  it('returns all_sources_failed when every exchange source fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network'); }));
    mocks.asterBalance.mockRejectedValue(new Error('network'));
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('all_sources_failed');
    expect(result.sources.every((source) => source.status !== 'ok')).toBe(true);
  });

  it('keeps positions from an answered wallet and marks the other wallet failed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.user === mocks.addresses[0]) throw new Error('network');
      return new Response(JSON.stringify({ assetPositions: [] }), { status: 200 });
    }));
    mocks.asterBalance.mockImplementation(async (address: string) => {
      if (address === mocks.addresses[0]) throw new Error('network');
      return { positions: [] };
    });
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.incomplete).toBe(true);
  });

  it('marks xyz failed independently while main remains ok with only two calls', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init.body));
      if (body.dex === 'xyz') throw new Error('xyz down');
      return new Response(JSON.stringify({ assetPositions: [] }), { status: 200 });
    }));
    mocks.asterBalance.mockResolvedValue({ positions: [] });
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.sources.find((source) => source.source === 'w1:hl')?.status).toBe('ok');
    expect(result.sources.find((source) => source.source === 'w1:hl-xyz')?.status).toBe('failed');
    expect(calls).toBeLessThanOrEqual(4);
  });

  it('marks a Hyperliquid response without assetPositions as failed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
    mocks.asterBalance.mockResolvedValue({ positions: [] });
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.sources.some((source) => source.status === 'failed')).toBe(true);
  });

  it('returns confirmed zero for empty arrays from all sources', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ assetPositions: [] }), { status: 200 })));
    mocks.addresses.splice(0, mocks.addresses.length, mocks.addresses[0]!);
    mocks.asterBalance.mockResolvedValue({ positions: [] });
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rows).toEqual([]);
    if (result.ok) expect(result.incomplete).toBe(false);
  });

  it('uses optional_failed for public Aster without saved keys', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ assetPositions: [] }), { status: 200 })));
    mocks.addresses.splice(0, mocks.addresses.length, mocks.addresses[0]!);
    mocks.asterBalance.mockRejectedValue(new Error('public down'));
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.sources.find((source) => source.source === 'w1:aster')?.status).toBe('optional_failed');
    if (result.ok) expect(result.incomplete).toBe(false);
  });

  it('marks signed Aster failure as failed and never emits wallet addresses in sources', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ assetPositions: [] }), { status: 200 })));
    mocks.addresses.splice(0, mocks.addresses.length, mocks.addresses[0]!);
    mocks.asterBalance.mockResolvedValue({ positions: [] });
    mocks.credentials.mockReturnValue({
      user: mocks.addresses[0],
      signer: 'signer',
      privateKey: 'private',
    });
    mocks.signed.mockRejectedValue(new Error('signed down'));
    const result = await fetchTradesExportLivePositions({ timeoutMs: 1000 });
    expect(result.sources.find((source) => source.source === 'w1:aster')?.status).toBe('failed');
    expect(JSON.stringify(result.sources)).not.toMatch(/0x[a-f0-9]{40}/i);
  });
});
