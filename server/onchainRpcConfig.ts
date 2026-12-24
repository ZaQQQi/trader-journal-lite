import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import {
  ONCHAIN_READ_CHAINS,
  defaultRpcMap,
  isOnchainReadChain,
  type OnchainReadChain,
} from '../src/onchain/onchainChains.ts';

const CONFIG_FILE = 'onchain-rpc.json';

export type OnchainRpcConfig = Partial<Record<OnchainReadChain, string>>;

function configFilePath(): string {
  // WEB: repo data/; Desktop (TJ_APP_DIR): …/app-data/ — never hardcode keys in the client.
  return path.join(getProjectDataDir(), CONFIG_FILE);
}

export function readOnchainRpcOverrides(): OnchainRpcConfig {
  const filePath = configFilePath();
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: OnchainRpcConfig = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!isOnchainReadChain(key)) continue;
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (!trimmed) continue;
      if (!/^https?:\/\//i.test(trimmed)) continue;
      out[key] = trimmed;
    }
    return out;
  } catch {
    return {};
  }
}

export function resolveOnchainRpcUrls(): Record<OnchainReadChain, string> {
  const defaults = defaultRpcMap();
  const overrides = readOnchainRpcOverrides();
  const out = { ...defaults };
  for (const chain of ONCHAIN_READ_CHAINS) {
    const override = overrides[chain]?.trim();
    if (override) out[chain] = override;
  }
  return out;
}

/** Public status for settings UI — never strips query keys from custom URLs (user owns them). */
export function getOnchainRpcStatus(): {
  defaults: Record<OnchainReadChain, string>;
  overrides: OnchainRpcConfig;
  effective: Record<OnchainReadChain, string>;
} {
  return {
    defaults: defaultRpcMap(),
    overrides: readOnchainRpcOverrides(),
    effective: resolveOnchainRpcUrls(),
  };
}

export function saveOnchainRpcOverrides(input: OnchainRpcConfig): OnchainRpcConfig {
  const next: OnchainRpcConfig = {};
  for (const chain of ONCHAIN_READ_CHAINS) {
    const raw = input[chain];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error(`Invalid RPC URL for ${chain}`);
    }
    next[chain] = trimmed;
  }
  const filePath = configFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileAtomic(filePath, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
