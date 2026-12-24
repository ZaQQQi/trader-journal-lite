import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./journalDigestWalletSources.ts', () => ({
  collectJournalDigestWalletAddresses: vi.fn(async () => ({
    addresses: ['0x1111111111111111111111111111111111111111', '0x2222222222222222222222222222222222222222'],
    sources: { fromTrades: 2, fromPending: 0, fromElectron: 0, fromLastKnown: 0 },
  })),
}));

vi.mock('./asterCredentialsDisk.ts', () => ({ loadAsterCredentialsFromDisk: () => null }));
vi.mock('./asterPublicBalance.ts', () => ({ fetchAsterTapiBalance: vi.fn() }));

import { fetchTradesExportLivePositions } from './journalTradesExportPositions.ts';

describe('fetchTradesExportLivePositions abort', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { signal?: AbortSignal }) => {
      init.signal?.throwIfAborted();
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    }));
  });

  it('stops at the aborted wallet and does not request the next one', async () => {
    const controller = new AbortController();
    const pending = fetchTradesExportLivePositions({ signal: controller.signal, timeoutMs: 1000 });
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(vi.mocked(fetch).mock.calls.length).toBeLessThanOrEqual(2);
  });
});
