import tls from 'node:tls';
import https from 'node:https';
import { Agent, setGlobalDispatcher } from 'undici';

export type SystemCaStatus =
  | 'ok'
  | 'failed'
  | 'skipped_non_windows'
  | 'unsupported_runtime';

export type SystemCaMethod =
  | 'setDefaultCACertificates'
  | 'undici_dispatcher'
  | 'none';

export interface InstallSystemCaOptions {
  platform?: NodeJS.Platform;
  tlsImpl?: typeof tls;
  httpsImpl?: typeof https;
  globalFetch?: typeof globalThis.fetch;
  undiciLoader?: () => unknown;
  logger?: (line: string) => void;
  fileLogger?: (line: string) => void;
  nodeVersion?: string;
  electronVersion?: string;
}

export interface InstallSystemCaResult {
  status: SystemCaStatus;
  method: SystemCaMethod;
  systemCount: number;
  defaultCount: number;
  totalCount: number;
  nodeVersion: string;
  electronVersion: string;
  error: string | null;
}

interface UndiciModule {
  Agent?: new (options: unknown) => unknown;
  setGlobalDispatcher?: (dispatcher: unknown) => void;
}

let installed = false;
let lastResult: InstallSystemCaResult | null = null;

function uniqueCertificates(values: string[]): string[] {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length > 0))];
}

function shortError(error: unknown): string {
  if (error instanceof Error) {
    return error.message.replace(/[\r\n]+/g, ' ').slice(0, 240) || error.name;
  }
  return String(error).replace(/[\r\n]+/g, ' ').slice(0, 240);
}

function completeResult(
  result: Omit<InstallSystemCaResult, 'nodeVersion' | 'electronVersion'>,
  nodeVersion: string,
  electronVersion: string,
): InstallSystemCaResult {
  return { ...result, nodeVersion, electronVersion };
}

function writeSystemCaLog(
  result: InstallSystemCaResult,
  options: InstallSystemCaOptions,
): void {
  let line: string;
  if (result.status === 'ok') {
    line =
      `[system-ca] win32 node=${result.nodeVersion} electron=${result.electronVersion}` +
      ` method=${result.method} system=${result.systemCount} default=${result.defaultCount}` +
      ` total=${result.totalCount}`;
  } else if (result.status === 'skipped_non_windows') {
    line = '[system-ca] skipped reason=non_windows';
  } else if (result.status === 'unsupported_runtime') {
    line = '[system-ca] skipped reason=unsupported_runtime';
  } else {
    line = `[system-ca] failed error=${result.error || 'unknown_error'}`;
  }

  if (options.logger) {
    try {
      options.logger(line);
    } catch {
      /* logging must never fail setup */
    }
  } else {
    console.info(line);
  }

  if (options.fileLogger) {
    try {
      options.fileLogger(line);
    } catch {
      /* logging must never fail setup */
    }
  } else if (!options.logger) {
    try {
      console.warn(line);
    } catch {
      /* logging must never fail setup */
    }
  }
}

export function installSystemCaTrust(
  options: InstallSystemCaOptions = {},
): InstallSystemCaResult {
  if (installed && lastResult) return lastResult;

  const nodeVersion = options.nodeVersion ?? process.version.replace(/^v/, '');
  const electronVersion =
    options.electronVersion ??
    process.versions.electron ??
    'unknown';
  const platform = options.platform ?? process.platform;

  if (platform !== 'win32') {
    const result = completeResult(
      {
        status: 'skipped_non_windows',
        method: 'none',
        systemCount: 0,
        defaultCount: 0,
        totalCount: 0,
        error: null,
      },
      nodeVersion,
      electronVersion,
    );
    installed = true;
    lastResult = result;
    writeSystemCaLog(result, options);
    return result;
  }

  const tlsImpl = options.tlsImpl ?? tls;
  const getCACertificates = (tlsImpl as typeof tls & {
    getCACertificates?: (type: 'default' | 'system') => string[];
  }).getCACertificates;

  if (typeof getCACertificates !== 'function') {
    const result = completeResult(
      {
        status: 'unsupported_runtime',
        method: 'none',
        systemCount: 0,
        defaultCount: 0,
        totalCount: 0,
        error: null,
      },
      nodeVersion,
      electronVersion,
    );
    installed = true;
    lastResult = result;
    writeSystemCaLog(result, options);
    return result;
  }

  try {
    let defaults: string[] = [];
    try {
      defaults = getCACertificates.call(tlsImpl, 'default');
    } catch {
      defaults = [...tlsImpl.rootCertificates];
    }

    const system = getCACertificates.call(tlsImpl, 'system');
    const combined = uniqueCertificates([...defaults, ...system]);

    if (typeof (tlsImpl as typeof tls & {
      setDefaultCACertificates?: (certs: string[]) => void;
    }).setDefaultCACertificates === 'function') {
      (tlsImpl as typeof tls & {
        setDefaultCACertificates: (certs: string[]) => void;
      }).setDefaultCACertificates(combined);
      const result = completeResult(
        {
          status: 'ok',
          method: 'setDefaultCACertificates',
          systemCount: system.length,
          defaultCount: defaults.length,
          totalCount: combined.length,
          error: null,
        },
        nodeVersion,
        electronVersion,
      );
      installed = true;
      lastResult = result;
      writeSystemCaLog(result, options);
      return result;
    }

    let undici: UndiciModule | null = null;

    if (options.undiciLoader) {
      undici = (options.undiciLoader() as UndiciModule | null) ?? null;
    } else {
      undici = {
        Agent: Agent as unknown as UndiciModule['Agent'],
        setGlobalDispatcher:
          setGlobalDispatcher as unknown as UndiciModule['setGlobalDispatcher'],
      };
    }

    if (
      !undici ||
      typeof undici.Agent !== 'function' ||
      typeof undici.setGlobalDispatcher !== 'function'
    ) {
      throw new Error('undici unavailable');
    }

    const dispatcher = new undici.Agent({ connect: { ca: combined } });
    undici.setGlobalDispatcher(dispatcher);

    const httpsImpl = options.httpsImpl ?? https;
    httpsImpl.globalAgent.options.ca = combined;

    const result = completeResult(
      {
        status: 'ok',
        method: 'undici_dispatcher',
        systemCount: system.length,
        defaultCount: defaults.length,
        totalCount: combined.length,
        error: null,
      },
      nodeVersion,
      electronVersion,
    );
    installed = true;
    lastResult = result;
    writeSystemCaLog(result, options);
    return result;
  } catch (error) {
    const result = completeResult(
      {
        status: 'failed',
        method: 'none',
        systemCount: 0,
        defaultCount: 0,
        totalCount: 0,
        error: shortError(error),
      },
      nodeVersion,
      electronVersion,
    );
    installed = true;
    lastResult = result;
    writeSystemCaLog(result, options);
    return result;
  }
}
