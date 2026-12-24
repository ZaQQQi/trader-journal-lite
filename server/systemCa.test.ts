import https from 'node:https';
import { describe, expect, it, vi } from 'vitest';
import { installSystemCaTrust } from './systemCa.ts';

function resetModuleState() {
  vi.resetModules();
}

function makeTls(defaults: string[], system: string[], extra: Record<string, unknown> = {}) {
  return {
    rootCertificates: ['root-fallback'],
    getCACertificates: vi.fn((type: 'default' | 'system') =>
      type === 'system' ? system : defaults,
    ),
    ...extra,
  } as unknown as typeof import('node:tls');
}

describe('installSystemCaTrust', () => {
  it('adds system certificates to defaults without duplicates', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const tlsImpl = makeTls(
      ['standard-1', 'standard-2'],
      ['standard-2', 'system-1'],
      { setDefaultCACertificates: vi.fn() },
    );

    const result = freshInstall({
      platform: 'win32',
      tlsImpl,
      logger: vi.fn(),
      electronVersion: '35.7.5',
    });

    expect(result.status).toBe('ok');
    expect(result.method).toBe('setDefaultCACertificates');
    expect(result.defaultCount).toBe(2);
    expect(result.systemCount).toBe(2);
    expect(result.totalCount).toBe(3);
  });

  it('does nothing on non-Windows', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const result = freshInstall({ platform: 'linux', logger: vi.fn() });
    expect(result.status).toBe('skipped_non_windows');
  });

  it('does nothing on unsupported runtimes', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const result = freshInstall({
      platform: 'win32',
      tlsImpl: { rootCertificates: [] } as unknown as typeof import('node:tls'),
      logger: vi.fn(),
    });
    expect(result.status).toBe('unsupported_runtime');
  });

  it('logs and falls back when system CA loading throws', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const log = vi.fn();
    const tlsImpl = {
      rootCertificates: ['standard'],
      getCACertificates: vi.fn((type: 'default' | 'system') => {
        if (type === 'system') throw new Error('certificate store unavailable');
        return ['standard'];
      }),
    } as unknown as typeof import('node:tls');

    const result = freshInstall({
      platform: 'win32',
      tlsImpl,
      logger: log,
    });

    expect(result.status).toBe('failed');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('failed'));
  });

  it('falls back safely when undici is unavailable', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const log = vi.fn();
    const tlsImpl = makeTls(['standard'], ['system']);
    const result = freshInstall({
      platform: 'win32',
      tlsImpl,
      undiciLoader: () => null,
      logger: log,
    });
    expect(result.status).toBe('failed');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('undici unavailable'));
  });

  it('is idempotent', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const setDefaultCACertificates = vi.fn();
    const tlsImpl = makeTls(['standard'], ['system'], { setDefaultCACertificates });
    const first = freshInstall({ platform: 'win32', tlsImpl, logger: vi.fn() });
    const second = freshInstall({ platform: 'win32', tlsImpl, logger: vi.fn() });
    expect(second).toBe(first);
    expect(setDefaultCACertificates).toHaveBeenCalledTimes(1);
  });

  it('configures undici and https global agent without disabling verification', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const setGlobalDispatcher = vi.fn();
    class Agent {
      options: unknown;
      constructor(options: unknown) {
        this.options = options;
      }
    }
    const httpsImpl = {
      globalAgent: { options: {} },
    } as unknown as typeof https;

    const result = freshInstall({
      platform: 'win32',
      tlsImpl: makeTls(['standard'], ['system']),
      httpsImpl,
      undiciLoader: () => ({ Agent, setGlobalDispatcher }),
      logger: vi.fn(),
    });

    expect(result.status).toBe('ok');
    expect(result.method).toBe('undici_dispatcher');
    expect(setGlobalDispatcher).toHaveBeenCalledTimes(1);
    expect((httpsImpl.globalAgent.options as { ca: string[] }).ca).toEqual([
      'standard',
      'system',
    ]);
  });

  it('uses the statically imported undici by default on Windows', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const tlsImpl = makeTls(
      ['standard'],
      ['-----BEGIN CERTIFICATE-----test-system-ca'],
    );
    const result = freshInstall({
      platform: 'win32',
      tlsImpl,
      logger: vi.fn(),
    });
    expect(result.status).toBe('ok');
    expect(result.method).toBe('undici_dispatcher');
  });

  it('never logs certificate contents or enables insecure verification', async () => {
    resetModuleState();
    const { installSystemCaTrust: freshInstall } = await import('./systemCa.ts');
    const log = vi.fn();
    const source = '-----BEGIN CERTIFICATE-----private-data';
    freshInstall({
      platform: 'win32',
      tlsImpl: makeTls(['standard'], [source], {
        setDefaultCACertificates: vi.fn(),
      }),
      logger: log,
    });
    const rendered = log.mock.calls.flat().join('\n');
    expect(rendered).not.toContain('BEGIN CERTIFICATE');
    expect(rendered).not.toContain('rejectUnauthorized');
  });

  it('is exported as the direct install function', () => {
    expect(typeof installSystemCaTrust).toBe('function');
  });
});
