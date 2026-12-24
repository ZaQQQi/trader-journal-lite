/** CDP: create legacy profile (asterCredentials:null), unlock via real unlockProfileDetailed path by filling form. Returns report. */
(async () => {
  const LEGACY = { version: 1, algorithm: 'PBKDF2', iterations: 210000, hash: 'SHA-256' };
  const PASSWORD = 'SmokeLegacyPass12';
  const USER = 'smoke-legacy-login@tj.local';
  const enc = new TextEncoder();
  const b64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function derive(password, salt, params) {
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
      'deriveKey',
    ]);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: params.iterations, hash: params.hash },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt'],
    );
  }
  async function wrap(masterRaw, password, params) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await derive(password, salt, params);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, masterRaw));
    const verifier = b64(
      new Uint8Array(await crypto.subtle.digest('SHA-256', await crypto.subtle.exportKey('raw', key))),
    );
    return { salt: b64(salt), wrap: { iv: b64(iv), data: b64(data) }, verifier, kdf: params };
  }

  const master = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const masterRaw = new Uint8Array(await crypto.subtle.exportKey('raw', master));
  const legacy = await wrap(masterRaw, PASSWORD, LEGACY);

  const vaultObj = {
    schema: 1,
    exportedAt: new Date().toISOString(),
    trades: Array.from({ length: 3 }, (_, i) => ({
      id: 'smoke-t' + i,
      market: 'crypto',
      asset: 'BTC',
      entryDate: '2026-01-01',
      entryPrice: 100,
      size: 1,
      quoteUnit: 'usdt',
      venue: '',
      dex: '',
      side: 'long',
      instrumentType: 'perp',
    })),
    holdings: [],
    spotPurchases: [],
    whiteBirdEntries: [],
    hyperliquidWallet: '',
    hyperliquidSyncWallets: [],
    hyperliquidWatchWallet: '',
    hyperliquidSavedWallets: [],
    aaveWatchWallet: '',
    aaveMarketId: 'ethereum',
    aaveSavedWallets: [],
    // Legacy vaults often store null here — must not black-screen unlock.
    asterCredentials: null,
    savedStorageLocations: [],
    myWallets: [],
  };
  const vaultIv = crypto.getRandomValues(new Uint8Array(12));
  const vaultData = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: vaultIv },
      master,
      enc.encode(JSON.stringify(vaultObj)),
    ),
  );
  const id = crypto.randomUUID();
  const record = {
    schema: 2,
    id,
    username: USER,
    email: USER,
    createdAt: new Date().toISOString(),
    passwordSalt: legacy.salt,
    passwordVerifier: legacy.verifier,
    passwordWrap: legacy.wrap,
    recoverySalt: legacy.salt,
    recoveryVerifier: legacy.verifier,
    recoveryWrap: legacy.wrap,
    vault: { iv: b64(vaultIv), data: b64(vaultData) },
  };
  localStorage.setItem('trade-journal:profile:v1:' + id, JSON.stringify(record));
  const idx = JSON.parse(
    localStorage.getItem('trade-journal:profiles-index:v1') ||
      '{"schema":1,"lastProfileId":null,"profiles":[]}',
  );
  idx.profiles = [
    { id, username: USER, email: USER, createdAt: record.createdAt },
    ...(idx.profiles || []).filter((p) => p.username !== USER),
  ];
  idx.lastProfileId = id;
  localStorage.setItem('trade-journal:profiles-index:v1', JSON.stringify(idx));
  localStorage.setItem(
    'trade-journal:profile-vault-disk:v1',
    JSON.stringify({ migrated: true, updatedAt: new Date().toISOString() }),
  );

  const setNative = (el, v) => {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    proto.set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // Live copy may open on PIN gate — switch to password form, then reload so
  // ProfileGate picks up the synthetic lastProfileId we just wrote.
  const switchPwd = [...document.querySelectorAll('button,a,[role="button"]')].find((el) =>
    /Войти по паролю|Sign in with password|Use password/i.test(el.textContent || ''),
  );
  if (switchPwd) switchPwd.click();
  await new Promise((r) => setTimeout(r, 200));
  location.reload();
  await new Promise((r) => setTimeout(r, 2500));

  const inputs = [...document.querySelectorAll('input')];
  const user =
    inputs.find((i) => /username|login|email/i.test(i.autocomplete || i.name || i.id || '')) ||
    inputs.find((i) => i.type === 'text' || i.type === 'email');
  const pass = inputs.find((i) => i.type === 'password');
  if (!user || !pass) {
    return {
      ok: false,
      reason: 'no_inputs',
      bodyHead: (document.body?.innerText || '').slice(0, 400),
    };
  }
  setNative(user, USER);
  setNative(pass, PASSWORD);
  const btn = [...document.querySelectorAll('button')].find((b) =>
    /Войти|Sign in|Log in/i.test(b.textContent || ''),
  );
  if (btn) btn.click();
  else {
    const form = document.querySelector('form');
    if (form) form.requestSubmit();
    else return { ok: false, reason: 'no_submit' };
  }

  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300));
    const body = document.body?.innerText || '';
    const rec = JSON.parse(localStorage.getItem('trade-journal:profile:v1:' + id) || 'null');
    const hasShell = /РАЗДЕЛЫ|Заблокировать/i.test(body);
    const stillLoadingApp = /Загрузка журнала/i.test(body);
    const leftLogin = !document.querySelector('input[type="password"]');
    // Wait until App lazy-chunk paints the shell — not just Suspense fallback.
    if (hasShell && leftLogin && !stillLoadingApp) {
      return {
        ok: true,
        bodyHead: body.slice(0, 400),
        passwordKdf: rec?.passwordKdf || null,
        hasPasswordField: !!document.querySelector('input[type="password"]'),
        rootKids: document.getElementById('root')?.children?.length ?? -1,
        appErrorVisible: /Не удалось открыть журнал/i.test(body),
        sectionErrorVisible: /Раздел не загрузился/i.test(body),
        hasShell: true,
      };
    }
    if (/неверн|unreadable|не удалось расшифр/i.test(body)) {
      return { ok: false, reason: 'auth_error', bodyHead: body.slice(0, 400) };
    }
    if (/Не удалось открыть журнал/i.test(body)) {
      return { ok: false, reason: 'app_error_boundary', bodyHead: body.slice(0, 400) };
    }
  }
  return {
    ok: false,
    reason: 'timeout',
    bodyHead: (document.body?.innerText || '').slice(0, 400),
    passwordKdf: JSON.parse(localStorage.getItem('trade-journal:profile:v1:' + id) || 'null')
      ?.passwordKdf,
  };
})()
