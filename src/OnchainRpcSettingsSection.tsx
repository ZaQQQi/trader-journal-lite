import { useEffect, useState } from 'react';
import { Network } from 'lucide-react';
import { apiGet, apiMutate } from '@/apiClient';
import { ONCHAIN_READ_CHAINS, type OnchainReadChain } from '@/onchain/onchainChains';
import { usePreferences } from '@/PreferencesContext';

type RpcStatus = {
  defaults: Record<OnchainReadChain, string>;
  overrides: Partial<Record<OnchainReadChain, string>>;
  effective: Record<OnchainReadChain, string>;
};

export default function OnchainRpcSettingsSection() {
  const { t } = usePreferences();
  const [draft, setDraft] = useState<Partial<Record<OnchainReadChain, string>>>({});
  const [defaults, setDefaults] = useState<Partial<Record<OnchainReadChain, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiGet('/api/onchain/rpc');
        const body = (await res.json()) as RpcStatus;
        setDefaults(body.defaults ?? {});
        setDraft(body.overrides ?? {});
      } catch {
        setMessage('Failed to load RPC config');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function save(overrides: Partial<Record<OnchainReadChain, string>>) {
    setMessage(null);
    const res = await apiMutate('/api/onchain/rpc', JSON.stringify({ overrides }));
    const body = (await res.json().catch(() => null)) as
      | (RpcStatus & { error?: string })
      | null;
    if (!res.ok) {
      setMessage(body?.error ?? `HTTP ${res.status}`);
      return;
    }
    setDraft(body?.overrides ?? {});
    setDefaults(body?.defaults ?? defaults);
    setMessage(t('settings.onchainRpcSaved'));
  }

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-1 flex items-center gap-2 text-ink-300">
        <Network size={15} />
        <h3 className="text-sm font-medium">{t('settings.onchainRpcTitle')}</h3>
      </div>
      <p className="mb-3 text-xs text-ink-500">{t('settings.onchainRpcHint')}</p>
      {loading ? (
        <p className="text-xs text-ink-500">…</p>
      ) : (
        <div className="space-y-2">
          {ONCHAIN_READ_CHAINS.map((chain) => (
            <label key={chain} className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-500">
                {chain}
              </span>
              <input
                type="url"
                value={draft[chain] ?? ''}
                placeholder={defaults[chain] ?? t('settings.onchainRpcPlaceholder')}
                onChange={(e) => setDraft((prev) => ({ ...prev, [chain]: e.target.value }))}
                className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-xs text-ink-100 outline-none focus:border-accent"
              />
            </label>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save(draft)}
          className="fluent-focus rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink-950 hover:bg-accent-strong"
        >
          {t('settings.onchainRpcSave')}
        </button>
        <button
          type="button"
          onClick={() => void save({})}
          className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:bg-ink-850"
        >
          {t('settings.onchainRpcReset')}
        </button>
      </div>
      {message ? <p className="mt-2 text-xs text-ink-400">{message}</p> : null}
    </section>
  );
}
