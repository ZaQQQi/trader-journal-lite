/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVM_ONCHAIN_CHAINS } from '../src/evmChains.ts';
import {
  clearEvmWalletBalancesCache,
  fetchEvmWalletBalances,
  prioritizeEvmWalletBalanceChains,
} from './evmWalletBalances.ts';

const HOLDER = '0x6ff780877a0eafbd43b863ad951d08e4f8b4b7bb';
const OTHER_HOLDER = '0x7ff780877a0eafbd43b863ad951d08e4f8b4b7bb';
const BSC_USDT = '0x55d398326f99059fF775485246999027B3197955';
const ARB_USDT = '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9';
/** 250 USDT with 18 decimals on BSC. */
const BSC_USDT_RAW = 250n * 10n ** 18n;
/** 250 USDT with 6 decimals on Arbitrum. */
const ARB_USDT_RAW = 250n * 10n ** 6n;

function rpcResult(value: bigint): Response {
  return Response.json({
    jsonrpc: '2.0',
    id: 1,
    result: `0x${value.toString(16).padStart(64, '0')}`,
  });
}

/** Never resolves on its own: only rejects when the caller aborts (respects the signal). */
function hangingResponse(init?: RequestInit): Promise<Response> {
  return new Promise<Response>((_, reject) => {
    const signal = init?.signal;
    const onAbort = () => reject(new DOMException('This operation was aborted', 'AbortError'));
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort);
  });
}

describe('fetchEvmWalletBalances known ERC-20 fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    clearEvmWalletBalancesCache();
  });

  it('includes USDT via RPC on BSC (no Blockscout index)', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('blockscout.com')) {
        return new Response('Blockscout down', { status: 503 });
      }

      if (method === 'POST') {
        const body = typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { method?: string; params?: unknown[] })
          : {};
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') {
          const call = body.params?.[0] as { to?: string; data?: string } | undefined;
          const token = String(call?.to ?? '');
          if (token.toLowerCase() === BSC_USDT.toLowerCase()) {
            return rpcResult(BSC_USDT_RAW);
          }
          return rpcResult(0n);
        }
      }

      if (url.includes('coins.llama.fi')) {
        return Response.json({ coins: {} });
      }

      return new Response(`unexpected fetch: ${method} ${url}`, { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const snap = await fetchEvmWalletBalances(HOLDER, ['bsc']);
    const usdt = snap.tokens.find((t) => t.chain === 'bsc' && t.symbol === 'USDT');
    expect(usdt).toBeDefined();
    expect(usdt!.amount).toBe(250);
    expect(usdt!.usdValue).toBe(250);
    expect(snap.totalUsd).toBeGreaterThan(200);
  });

  it('keeps known ERC-20 rows when Blockscout requests fail', async () => {
    let blockscoutHits = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('blockscout.com')) {
        blockscoutHits += 1;
        return new Response('Blockscout down', { status: 503 });
      }

      if (method === 'POST') {
        const body = typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { method?: string; params?: unknown[] })
          : {};
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') {
          const call = body.params?.[0] as { to?: string } | undefined;
          const token = String(call?.to ?? '');
          if (token.toLowerCase() === ARB_USDT.toLowerCase()) {
            return rpcResult(ARB_USDT_RAW);
          }
          return rpcResult(0n);
        }
      }

      if (url.includes('coins.llama.fi')) {
        return Response.json({ coins: {} });
      }

      return new Response(`unexpected fetch: ${method} ${url}`, { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const snap = await fetchEvmWalletBalances(HOLDER, ['arbitrum']);
    const usdt = snap.tokens.find((t) => t.chain === 'arbitrum' && t.symbol === 'USDT');
    expect(blockscoutHits).toBeGreaterThan(0);
    expect(usdt).toBeDefined();
    expect(usdt!.amount).toBe(250);
    expect(snap.totalUsd).toBeGreaterThan(200);
  });

  it('uses the short server cache and coalesces native rates for a batch of addresses', async () => {
    let rateRequests = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'POST') {
        const body = typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { method?: string })
          : {};
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      if (url.includes('coins.llama.fi')) {
        rateRequests += 1;
        return Response.json({
          coins: { 'coingecko:binancecoin': { price: 600 } },
        });
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([
      fetchEvmWalletBalances(HOLDER, ['bsc']),
      fetchEvmWalletBalances(OTHER_HOLDER, ['bsc']),
    ]);
    const requestsAfterBatch = fetchMock.mock.calls.length;
    await fetchEvmWalletBalances(HOLDER, ['bsc']);

    expect(rateRequests).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(requestsAfterBatch);
  });

  it('prioritizes primary networks without dropping any requested network', () => {
    const ordered = prioritizeEvmWalletBalanceChains([...EVM_ONCHAIN_CHAINS].reverse());
    expect(ordered.slice(0, 6)).toEqual([
      'ethereum',
      'base',
      'arbitrum',
      'bsc',
      'polygon',
      'optimism',
    ]);
    expect([...ordered].sort()).toEqual([...EVM_ONCHAIN_CHAINS].sort());
  });

  it('returns successful chain data alongside per-chain failures', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('blockscout.com')) {
        return new Response('indexer timed out', { status: 503 });
      }
      if (method === 'POST') {
        const body = typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { method?: string })
          : {};
        if (body.method === 'eth_getBalance' && url.includes('ethereum-rpc')) {
          return new Response('RPC timed out', { status: 503 });
        }
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const snapshot = await fetchEvmWalletBalances(HOLDER, ['ethereum', 'bsc']);
    expect(snapshot.loadedChains).toContain('bsc');
    expect(snapshot.errors.ethereum).toMatchObject({ kind: 'http', status: 503 });
  });

  it('falls back from a blocked RPC and sticks to the successful URL', async () => {
    let primaryRequests = 0;
    let fallbackRequests = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) {
        return Response.json({ coins: { 'coingecko:ethereum': { price: 2_000 } } });
      }
      if (url.includes('blockscout.com')) {
        return new Response('forbidden', { status: 403 });
      }
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body)) as { method?: string };
        if (url === 'https://mainnet.base.org') {
          primaryRequests += 1;
          return new Response('blocked', { status: 403 });
        }
        if (url === 'https://base-rpc.publicnode.com') {
          fallbackRequests += 1;
          if (body.method === 'eth_getBalance') {
            return Response.json({ jsonrpc: '2.0', id: 1, result: `0x${(10n ** 18n).toString(16)}` });
          }
          return rpcResult(0n);
        }
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchEvmWalletBalances(HOLDER, ['base']);
    const primaryAfterFirst = primaryRequests;
    const second = await fetchEvmWalletBalances(OTHER_HOLDER, ['base']);

    expect(first.loadedChains).toContain('base');
    expect(first.errors.base).toBeUndefined();
    expect(first.degraded?.base).toBe('indexer_unavailable');
    expect(second.errors.base).toBeUndefined();
    expect(primaryRequests).toBe(primaryAfterFirst);
    expect(fallbackRequests).toBeGreaterThan(0);
  });

  it.each(['ECONNRESET', 'method eth_getBalance does not exist'])(
    'falls back after %s',
    async (failure) => {
      clearEvmWalletBalancesCache();
      let primaryRequests = 0;
      let fallbackRequests = 0;
      const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
        if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
        if ((init?.method ?? '').toUpperCase() === 'POST') {
          const body = JSON.parse(String(init?.body)) as { method?: string };
          if (url === 'https://mainnet.base.org') {
            primaryRequests += 1;
            if (failure === 'ECONNRESET') throw new Error(failure);
            return Response.json({
              jsonrpc: '2.0',
              id: 1,
              error: { message: failure },
            });
          }
          if (url === 'https://base-rpc.publicnode.com') {
            fallbackRequests += 1;
            return body.method === 'eth_getBalance'
              ? Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' })
              : rpcResult(0n);
          }
        }
        return new Response('unexpected request', { status: 500 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const snapshot = await fetchEvmWalletBalances(OTHER_HOLDER, ['base']);

      expect(primaryRequests).toBeGreaterThan(0);
      expect(fallbackRequests).toBeGreaterThan(0);
      expect(snapshot.errors.base).toBeUndefined();
    },
  );

  it('marks Blockscout 403, Cloudflare HTML, and an unsafe redirect as degraded only', async () => {
    const indexerHits = new Map<string, number>();
    const chainHosts = [
      ['base.blockscout.com', 'base'],
      ['polygon.blockscout.com', 'polygon'],
      ['gnosis.blockscout.com', 'gnosis'],
    ] as const;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) {
        return Response.json({
          coins: {
            'coingecko:ethereum': { price: 2_000 },
            'coingecko:polygon-ecosystem-token': { price: 1 },
          },
        });
      }
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body)) as { method?: string };
        if (body.method === 'eth_getBalance') {
          return Response.json({
            jsonrpc: '2.0',
            id: 1,
            result: `0x${(10n ** 18n).toString(16)}`,
          });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      const host = chainHosts.find(([name]) => url.includes(name))?.[0];
      if (host) {
        indexerHits.set(host, (indexerHits.get(host) ?? 0) + 1);
        if (host === 'base.blockscout.com') return new Response('Forbidden', { status: 403 });
        if (host === 'polygon.blockscout.com') {
          return new Response('<html>Cloudflare</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        const redirected = Response.json({ items: [], next_page_params: null });
        Object.defineProperty(redirected, 'url', { value: 'https://gnosisscan.io/api/v2' });
        return redirected;
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await fetchEvmWalletBalances(HOLDER, ['base', 'polygon', 'gnosis']);
    await new Promise((resolve) => setImmediate(resolve));
    const snapshot = await fetchEvmWalletBalances(HOLDER, ['base', 'polygon', 'gnosis']);

    expect(snapshot.loadedChains).toEqual(expect.arrayContaining(['base', 'polygon', 'gnosis']));
    expect(snapshot.errors).toEqual({});
    expect(snapshot.degraded).toEqual({
      base: 'indexer_unavailable',
      polygon: 'indexer_unavailable',
      gnosis: 'indexer_unavailable',
    });
    expect(snapshot.tokens.some((token) => token.chain === 'base' && token.amount === 1)).toBe(true);
    expect(snapshot.tokens.some((token) => token.chain === 'polygon' && token.amount === 1)).toBe(true);
    expect(snapshot.tokens.some((token) => token.chain === 'gnosis' && token.amount === 1)).toBe(true);
    const hitsAfterFailure = [...indexerHits.values()];
    expect(hitsAfterFailure).toHaveLength(3);
    expect(hitsAfterFailure.every((hits) => hits > 0 && hits <= 2)).toBe(true);

    await fetchEvmWalletBalances(OTHER_HOLDER, ['base', 'polygon', 'gnosis']);
    expect([...indexerHits.values()]).toEqual(hitsAfterFailure);
  });

  it('uses the RPC cooldown when every configured endpoint fails', async () => {
    let rpcRequests = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        rpcRequests += 1;
        return new Response('unavailable', { status: 503 });
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchEvmWalletBalances(HOLDER, ['base']);
    const afterFirst = rpcRequests;
    const second = await fetchEvmWalletBalances(OTHER_HOLDER, ['base']);

    expect(first.errors.base).toMatchObject({ kind: 'http', status: 503 });
    expect(second.errors.base).toMatchObject({ kind: 'unavailable' });
    expect(rpcRequests).toBe(afterFirst);
  });

  it('returns primary chains within budget while a non-priority network continues in background', async () => {
    vi.useFakeTimers();
    const slowResponseControls: { release?: (response: Response) => void } = {};
    const slowResponse = new Promise<Response>((resolve) => {
      slowResponseControls.release = resolve;
    });
    const chains = ['ethereum', 'base', 'arbitrum', 'bsc', 'polygon', 'optimism', 'blast'] as const;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body)) as { method?: string };
        if (url === 'https://rpc.blast.io' && body.method === 'eth_getBalance') {
          return slowResponse;
        }
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstRequest = fetchEvmWalletBalances(HOLDER, [...chains]);
    await vi.advanceTimersByTimeAsync(4_500);
    const partial = await firstRequest;

    expect(partial.complete).toBe(false);
    expect(partial.pendingChains).toContain('blast');
    expect(partial.loadedChains).toEqual([
      'ethereum',
      'base',
      'arbitrum',
      'bsc',
      'polygon',
      'optimism',
    ]);

    slowResponseControls.release?.(Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' }));
    for (let index = 0; index < 20; index += 1) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    const complete = await fetchEvmWalletBalances(HOLDER, [...chains]);
    expect(complete.complete).toBe(true);
    expect(complete.pendingChains).toEqual([]);
    expect(complete.loadedChains).toContain('blast');
  });

  it('marks settled network results complete without waiting for native rates', async () => {
    let finishRates: (response: Response) => void = () => undefined;
    const ratesPending = new Promise<Response>((resolve) => {
      finishRates = resolve;
    });
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return ratesPending;
      if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body)) as { method?: string };
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const snapshot = await fetchEvmWalletBalances(HOLDER, ['base']);
    expect(snapshot.complete).toBe(true);
    expect(snapshot.pendingChains).toEqual([]);

    finishRates(Response.json({ coins: { 'coingecko:ethereum': { price: 2_000 } } }));
    await Promise.resolve();
    await Promise.resolve();
  });

  it('resolves the initial snapshot as soon as priority networks close, before the budget', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { method?: string };
        if (url === 'https://rpc.blast.io' && body.method === 'eth_getBalance') {
          return hangingResponse(init);
        }
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const chains = ['ethereum', 'base', 'arbitrum', 'bsc', 'polygon', 'optimism', 'blast'] as const;
    const firstRequest = fetchEvmWalletBalances(HOLDER, [...chains]);
    let resolved = false;
    void firstRequest.then(
      () => { resolved = true; },
      () => { resolved = true; },
    );

    await vi.advanceTimersByTimeAsync(1_000);
    expect(resolved).toBe(true);

    const partial = await firstRequest;
    expect(partial.complete).toBe(false);
    expect(partial.pendingChains).toContain('blast');
    expect(partial.loadedChains).toEqual([
      'ethereum',
      'base',
      'arbitrum',
      'bsc',
      'polygon',
      'optimism',
    ]);
  });

  it('releases a stuck network via the per-chain budget without blocking the rest', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { method?: string };
        if ((url.includes('gnosis') || url.includes('gateway.fm')) &&
          body.method === 'eth_getBalance') {
          return hangingResponse(init);
        }
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const chains = ['ethereum', 'base', 'arbitrum', 'bsc', 'polygon', 'optimism', 'gnosis'] as const;
    const firstRequest = fetchEvmWalletBalances(HOLDER, [...chains]);
    await vi.advanceTimersByTimeAsync(3_000);
    const partial = await firstRequest;

    expect(partial.complete).toBe(false);
    expect(partial.pendingChains).toContain('gnosis');
    expect(partial.errors.gnosis).toBeUndefined();
    expect(partial.loadedChains).toEqual([
      'ethereum',
      'base',
      'arbitrum',
      'bsc',
      'polygon',
      'optimism',
    ]);

    await vi.advanceTimersByTimeAsync(8_000);
    const complete = await fetchEvmWalletBalances(HOLDER, [...chains]);
    expect(complete.complete).toBe(true);
    expect(complete.errors.gnosis).toMatchObject({ kind: 'timeout' });
    expect(complete.loadedChains).toEqual([
      'ethereum',
      'base',
      'arbitrum',
      'bsc',
      'polygon',
      'optimism',
    ]);
  });

  it('reuses a ready network from the per-chain cache instead of re-fetching it', async () => {
    let ethereumRpcHits = 0;
    let bscRpcHits = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('coins.llama.fi')) return Response.json({ coins: {} });
      if (url.includes('blockscout.com')) return new Response('unavailable', { status: 503 });
      if ((init?.method ?? '').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { method?: string };
        if (url.includes('ethereum-rpc.publicnode.com')) {
          ethereumRpcHits += 1;
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (url.includes('bsc-dataseed1')) {
          bscRpcHits += 1;
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_getBalance') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: '0x0' });
        }
        if (body.method === 'eth_call') return rpcResult(0n);
      }
      return new Response('unexpected request', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await fetchEvmWalletBalances(HOLDER, ['ethereum']);
    const ethereumHitsAfterFirst = ethereumRpcHits;
    expect(ethereumHitsAfterFirst).toBeGreaterThan(0);

    const snapshot = await fetchEvmWalletBalances(HOLDER, ['ethereum', 'bsc']);
    expect(snapshot.complete).toBe(true);
    expect(snapshot.loadedChains).toEqual(['ethereum', 'bsc']);
    expect(ethereumRpcHits).toBe(ethereumHitsAfterFirst);
    expect(bscRpcHits).toBeGreaterThan(0);
  });
});
