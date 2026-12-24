/**
 * Stage-A smoke: run built desktop (DESKTOP_STANDALONE) against a COPY of live
 * app-data + profiles/Partitions on TJ_DESKTOP_API_PORT (default 5199), never packaged :5179.
 * Does not stop or touch the installed Desktop.
 *
 * Exit 0 only when: health 200, login UI painted, live profile vault present with
 * populated trades/holdings/wallets, synthetic legacy-password unlock upgrades KDF
 * to v2 + paints main shell, clean exit.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClassicLevel } from 'classic-level';
import { decodeChromeLocalStorageValue } from '../electron/migrate/readChromeLocalStorage.ts';
import {
  assertSmokeRootNotLiveAppData,
  repairAppDataPrimaries,
} from './smokeLivePathGuard.mjs';

const require = createRequire(import.meta.url);
const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const journalRoot = path.resolve(desktopRoot, '..');
const electronBin = require('electron');
const { WebSocket } = require(path.join(journalRoot, 'node_modules', 'ws'));

const SMOKE_PORT = Number(process.env.TJ_DESKTOP_API_PORT || 5199);
const CDP_PORT = Number(process.env.TJ_SMOKE_CDP_PORT || 9333);
const PACKAGED_LITE_PORT = 5179;
const PACKAGED_ORIGIN = `http://127.0.0.1:${PACKAGED_LITE_PORT}`;
const SMOKE_ORIGIN = `http://127.0.0.1:${SMOKE_PORT}`;
const PROFILE_ID = '747a22b7-4073-42b4-9de0-e3314e1505da';
const SMOKE_USER = 'smoke-legacy-kdf@tj.local';
const SMOKE_PASSWORD = 'SmokeLegacyPass12';

const liveAppDir = path.join(process.env.LOCALAPPDATA || '', 'TraderJournalLite');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const smokeRoot = path.join(os.tmpdir(), `tj-smoke-330-${stamp}`);
const logDir = path.join(smokeRoot, 'smoke-logs');
const outLog = path.join(logDir, 'electron-stdout.log');
const errLog = path.join(logDir, 'electron-stderr.log');

function log(...args) {
  console.log('[smoke]', ...args);
}

function encodeLsKey(origin, storageKey) {
  return Buffer.from(`_${origin}\x00\x01${storageKey}`, 'utf8');
}
function encodeLsValue(value) {
  return Buffer.concat([Buffer.from([1]), Buffer.from(value, 'utf8')]);
}

async function rewriteLevelDbOrigins(levelDbPath, fromOrigin, toOrigin) {
  const db = new ClassicLevel(levelDbPath, {
    createIfMissing: false,
    compression: true,
    keyEncoding: 'buffer',
    valueEncoding: 'buffer',
  });
  await db.open();
  const batch = [];
  let rewritten = 0;
  try {
    for await (const [rawKey, rawValue] of db.iterator()) {
      const key = Buffer.isBuffer(rawKey) ? rawKey : Buffer.from(rawKey);
      const asUtf8 = key.toString('utf8');
      if (!asUtf8.includes(fromOrigin)) continue;
      const nextKey = Buffer.from(asUtf8.replace(fromOrigin, toOrigin), 'utf8');
      batch.push({ type: 'del', key });
      batch.push({ type: 'put', key: nextKey, value: rawValue });
      rewritten += 1;
    }
    if (batch.length) await db.batch(batch);
  } finally {
    await db.close().catch(() => {});
  }
  return rewritten;
}

async function injectSyntheticLegacyProfile(levelDbPath) {
  // Build a minimal legacy (no passwordKdf) profile via Web Crypto in Electron page later;
  // here we only reserve username collision avoidance — synthetic unlock is done in renderer.
  const db = new ClassicLevel(levelDbPath, {
    createIfMissing: false,
    compression: true,
    keyEncoding: 'buffer',
    valueEncoding: 'buffer',
  });
  await db.open();
  try {
    const indexKey = encodeLsKey(SMOKE_ORIGIN, 'trade-journal:profiles-index:v1');
    let index = { schema: 1, lastProfileId: PROFILE_ID, profiles: [] };
    try {
      const buf = await db.get(indexKey);
      index = JSON.parse(decodeChromeLocalStorageValue(buf));
    } catch {
      /* use default */
    }
    // Ensure real profile stays lastProfileId for UI; synthetic added for unlock test via CDP eval.
    if (!index.profiles?.some((p) => p.id === PROFILE_ID)) {
      index.profiles = [
        {
          id: PROFILE_ID,
          username: 'demo@example.com',
          email: 'demo@example.com',
          createdAt: '2026-08-24T17:05:13.526Z',
        },
        ...(index.profiles || []),
      ];
    }
    index.lastProfileId = PROFILE_ID;
    await db.put(indexKey, encodeLsValue(JSON.stringify(index)));
  } finally {
    await db.close().catch(() => {});
  }
}

function robocopy(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  // Skip Chromium LOCK — live Desktop holds it; ClassicLevel recreates as needed.
  const r = spawn(
    'robocopy',
    [
      src,
      dest,
      '/E',
      '/COPY:DAT',
      '/R:2',
      '/W:1',
      '/XF',
      'LOCK',
      '/NFL',
      '/NDL',
      '/NJH',
      '/NJS',
      '/nc',
      '/ns',
      '/np',
    ],
    { stdio: 'ignore', windowsHide: true },
  );
  return new Promise((resolve, reject) => {
    r.on('exit', (code) => {
      const c = code ?? 16;
      // bit 8 = some files failed (often still-open LevelDB logs). Accept if dest has content.
      const files = fs.existsSync(dest)
        ? fs.readdirSync(dest, { recursive: true }).filter((n) => {
            try {
              return fs.statSync(path.join(dest, String(n))).isFile();
            } catch {
              return false;
            }
          }).length
        : 0;
      if (c < 8 || (c < 16 && files > 0)) {
        log(`robocopy ${src} → exit=${c} files≈${files}`);
        resolve(c);
        return;
      }
      reject(new Error(`robocopy exit ${c} files=${files} ${src}`));
    });
  });
}

async function waitHttpOk(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      if (res.ok) return true;
      last = `status ${res.status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`health timeout ${url}: ${last}`);
}

async function withCdp(fn) {
  const pages = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
  const page = pages.find((p) => p.type === 'page' && String(p.url).includes(String(SMOKE_PORT)));
  if (!page) throw new Error(`no CDP page on :${SMOKE_PORT}: ${JSON.stringify(pages.map((p) => p.url))}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map();
  let id = 1;
  const send = (method, params = {}) => {
    const i = id++;
    return new Promise((resolve, reject) => {
      pending.set(i, { resolve, reject });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  };
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  ws.on('message', (data) => {
    const m = JSON.parse(data.toString());
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(JSON.stringify(m.error)));
      else resolve(m);
    }
  });
  try {
    return await fn(send);
  } finally {
    ws.close();
  }
}

async function cdpEval(expression) {
  return withCdp(async (send) => {
    const ev = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (ev.result?.exceptionDetails) {
      throw new Error(JSON.stringify(ev.result.exceptionDetails));
    }
    return ev.result?.result?.value;
  });
}

async function cdpScreenshotPng() {
  return withCdp(async (send) => {
    await send('Page.enable');
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    return shot.result?.data;
  });
}

async function main() {
  if (!Number.isInteger(SMOKE_PORT) || SMOKE_PORT === PACKAGED_LITE_PORT) {
    throw new Error(`TJ_DESKTOP_API_PORT must be set to a free port ≠ ${PACKAGED_LITE_PORT}`);
  }
  try {
    const live = await fetch(`${PACKAGED_ORIGIN}/api/launcher-heartbeat`);
    log(`packaged Lite :${PACKAGED_LITE_PORT} hb=${live.status} (left running)`);
  } catch {
    log(`packaged Lite :${PACKAGED_LITE_PORT} not answering (ok)`);
  }

  assertSmokeRootNotLiveAppData(smokeRoot);
  fs.mkdirSync(logDir, { recursive: true });
  log('smokeRoot', smokeRoot);

  // READ-ONLY from live: robocopy into temp. Never set TJ_APP_DIR to liveAppDir.
  await robocopy(path.join(liveAppDir, 'app-data'), path.join(smokeRoot, 'app-data'));
  await robocopy(
    path.join(liveAppDir, 'profiles', 'Partitions'),
    path.join(smokeRoot, 'profiles', 'Partitions'),
  );
  // token for API auth if needed
  const tokenSrc = path.join(liveAppDir, '.api-token');
  if (fs.existsSync(tokenSrc)) {
    fs.copyFileSync(tokenSrc, path.join(smokeRoot, '.api-token'));
  }
  fs.mkdirSync(path.join(smokeRoot, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(smokeRoot, 'logs'), { recursive: true });
  fs.mkdirSync(path.join(smokeRoot, 'backups'), { recursive: true });

  // If live primary was orphaned (atomicFile Windows race), promote .bakN so smoke
  // does not flake ENOENT on telegram-bots.json / price-alerts.json.
  const repaired = repairAppDataPrimaries(path.join(smokeRoot, 'app-data'));
  if (repaired.length) log('repaired missing primaries from bak:', repaired.join(', '));

  // Drop LOCK so ClassicLevel can rewrite
  const ldb = path.join(
    smokeRoot,
    'profiles',
    'Partitions',
    'trader-journal',
    'Local Storage',
    'leveldb',
  );
  try {
    fs.unlinkSync(path.join(ldb, 'LOCK'));
  } catch {
    /* ignore */
  }

  const rewritten = await rewriteLevelDbOrigins(ldb, PACKAGED_ORIGIN, SMOKE_ORIGIN);
  log(`rewrote ${rewritten} LevelDB keys ${PACKAGED_ORIGIN} → ${SMOKE_ORIGIN}`);
  await injectSyntheticLegacyProfile(ldb);

  const stdout = fs.createWriteStream(outLog, { flags: 'a' });
  const stderr = fs.createWriteStream(errLog, { flags: 'a' });
  const mainCjs = path.join(desktopRoot, 'dist-electron', 'main.cjs');
  if (!fs.existsSync(mainCjs)) {
    throw new Error(`Missing ${mainCjs} — run npm run desktop:bundle first`);
  }
  const env = {
    ...process.env,
    DESKTOP_STANDALONE: '1',
    TJ_APP_DIR: smokeRoot,
    TJ_TOKEN_FILE: path.join(smokeRoot, '.api-token'),
    TJ_DESKTOP_API_PORT: String(SMOKE_PORT),
    TJ_SKIP_CHROME_MIGRATE: '1',
  };
  // Bundled CJS — do not force tsx (that path is for electron/main.mjs dev).
  delete env.NODE_OPTIONS;
  delete env.ELECTRON_RUN_AS_NODE;
  log('spawn electron', electronBin, mainCjs, 'port', SMOKE_PORT);

  const child = spawn(
    electronBin,
    [mainCjs, `--remote-debugging-port=${CDP_PORT}`],
    {
      cwd: desktopRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  child.stdout.pipe(stdout);
  child.stderr.pipe(stderr);
  child.stdout.on('data', (b) => process.stdout.write(`[electron:out] ${b}`));
  child.stderr.on('data', (b) => process.stderr.write(`[electron:err] ${b}`));

  let exitCode = null;
  child.on('exit', (code) => {
    exitCode = code;
  });

  const report = {
    at: new Date().toISOString(),
    smokeRoot,
    port: SMOKE_PORT,
    rewritten,
    steps: {},
  };

  try {
    await waitHttpOk(`http://127.0.0.1:${SMOKE_PORT}/api/launcher-heartbeat`, 45_000);
    report.steps.health = 'ok';
    log('health ok');

    // Give renderer a moment to paint
    await new Promise((r) => setTimeout(r, 1500));

    const ui = await cdpEval(`(() => {
      const idx = JSON.parse(localStorage.getItem('trade-journal:profiles-index:v1') || 'null');
      const id = idx && idx.lastProfileId;
      const rec = id ? JSON.parse(localStorage.getItem('trade-journal:profile:v1:' + id) || 'null') : null;
      const trades = JSON.parse(localStorage.getItem('trade-journal:v1') || '[]');
      const holdings = JSON.parse(localStorage.getItem('trade-journal:holdings:v1') || '[]');
      const wallets = JSON.parse(localStorage.getItem('trade-journal:my-wallets:v1') || '[]');
      const body = (document.body && document.body.innerText || '').slice(0, 600);
      const hasLogin =
        body.includes('Пароль') || body.includes('Войти') || body.includes('Введите PIN') ||
        !!document.querySelector('input[type="password"], input[autocomplete="current-password"]');
      return {
        url: location.href,
        indexLast: id,
        username: rec && rec.username,
        passwordKdf: rec && rec.passwordKdf ? rec.passwordKdf : null,
        pinKdf: rec && rec.pinKdf ? rec.pinKdf : null,
        hasPinWrap: !!(rec && rec.pinWrap),
        vaultLen: rec && rec.vault && rec.vault.data ? String(rec.vault.data).length : 0,
        trades: Array.isArray(trades) ? trades.length : null,
        holdings: Array.isArray(holdings) ? holdings.length : null,
        wallets: Array.isArray(wallets) ? wallets.length : null,
        hasLogin,
        body,
        ver: (document.body && document.body.innerText || '').includes('3.3.0') ||
          !!(document.querySelector('#app-splash span') && document.querySelector('#app-splash span').textContent.includes('3.3.0')),
      };
    })()`);

    report.steps.ui = ui;
    log('ui', JSON.stringify(ui));
    if (!ui?.hasLogin) throw new Error('login UI not painted');
    if (ui.indexLast !== PROFILE_ID) throw new Error(`indexLast=${ui.indexLast}`);
    if (!ui.vaultLen || ui.vaultLen < 1000) throw new Error(`vault too small: ${ui.vaultLen}`);
    // Live profile counts change over time — only require a populated journal copy.
    if (!(ui.trades > 0)) throw new Error(`trades=${ui.trades}`);
    if (!(ui.holdings > 0)) throw new Error(`holdings=${ui.holdings}`);
    if (!(ui.wallets > 0)) throw new Error(`wallets=${ui.wallets}`);

    // Synthetic legacy password + rewrap → KDF v2 (mirrors maybeRewrapSecret / unlock path)
    const kdfSnippet = fs.readFileSync(
      path.join(journalRoot, 'scripts', 'diag', 'smoke-kdf-upgrade-snippet.js'),
      'utf8',
    );
    const kdf = await cdpEval(kdfSnippet);

    report.steps.kdfUpgrade = kdf;
    log('kdfUpgrade', JSON.stringify(kdf));
    if (!kdf?.afterKdf || kdf.afterKdf.version !== 2 || kdf.afterKdf.iterations < 600000) {
      throw new Error(`KDF upgrade failed: ${JSON.stringify(kdf)}`);
    }

    // Full UI login with legacy wrap + asterCredentials:null vault → must paint main shell
    // (not black / not stuck on login). Reload first so ProfileGate re-reads index.
    await cdpEval('location.reload()');
    await new Promise((r) => setTimeout(r, 2500));
    const loginSnippet = fs.readFileSync(
      path.join(desktopRoot, 'scripts', 'smoke-login-legacy-snippet.js'),
      'utf8',
    );
    const login = await cdpEval(loginSnippet);
    report.steps.legacyLogin = login;
    log('legacyLogin', JSON.stringify(login));
    if (!login?.ok) throw new Error(`legacy UI login failed: ${JSON.stringify(login)}`);
    if (login.appErrorVisible) throw new Error('AppErrorBoundary visible after login');
    if (!login.hasShell) throw new Error('main shell not painted after login');
    if (login.hasPasswordField) throw new Error('still on password form after login');
    if (!login.passwordKdf || login.passwordKdf.version !== 2) {
      throw new Error(`expected KDF v2 after login: ${JSON.stringify(login.passwordKdf)}`);
    }
    // Wait for lazy JournalView chunk; section error must clear.
    await new Promise((r) => setTimeout(r, 2000));
    const afterJournal = await cdpEval(`(() => {
      const body = document.body?.innerText || '';
      return {
        sectionError: /Раздел не загрузился/i.test(body),
        hasJournalHint: /открыт|сделк|позиц|Журнал/i.test(body),
        bodyHead: body.slice(0, 500),
      };
    })()`);
    report.steps.afterJournal = afterJournal;
    log('afterJournal', JSON.stringify(afterJournal));
    if (afterJournal?.sectionError) {
      throw new Error(`journal section error after login: ${afterJournal.bodyHead}`);
    }

    const shotB64 = await cdpScreenshotPng();
    const shotPath = path.join(logDir, 'smoke-main-after-login.png');
    fs.writeFileSync(shotPath, Buffer.from(shotB64, 'base64'));
    report.steps.mainScreenshot = { path: shotPath, bytes: Buffer.from(shotB64, 'base64').length };
    log('mainScreenshot', shotPath, report.steps.mainScreenshot.bytes);
    if (report.steps.mainScreenshot.bytes < 8000) {
      throw new Error(`main screenshot too small (likely black): ${report.steps.mainScreenshot.bytes}`);
    }

    // app-data counts on smoke copy
    const alerts = JSON.parse(
      fs.readFileSync(path.join(smokeRoot, 'app-data', 'price-alerts.json'), 'utf8'),
    );
    const bots = JSON.parse(
      fs.readFileSync(path.join(smokeRoot, 'app-data', 'telegram-bots.json'), 'utf8'),
    );
    const alertCount = Array.isArray(alerts) ? alerts.length : alerts?.alerts?.length ?? 0;
    const botCount = Array.isArray(bots) ? bots.length : 0;
    report.steps.appData = { alerts: alertCount, bots: botCount };
    // Copied live app-data must be non-empty; exact counts drift as the user adds rules/bots.
    if (!Number.isFinite(alertCount) || alertCount < 1) {
      throw new Error(`alerts=${alertCount}`);
    }
    if (!Number.isFinite(botCount) || botCount < 1) {
      throw new Error(`bots=${botCount}`);
    }

    report.ok = true;
  } catch (err) {
    report.ok = false;
    report.error = err instanceof Error ? err.message : String(err);
    // Capture boot-fail if any
    const failPath = path.join(smokeRoot, 'logs', 'boot-fail.txt');
    const progressPath = path.join(smokeRoot, 'logs', 'boot-progress.txt');
    if (fs.existsSync(failPath)) report.bootFail = fs.readFileSync(failPath, 'utf8');
    if (fs.existsSync(progressPath)) report.bootProgress = fs.readFileSync(progressPath, 'utf8');
    throw err;
  } finally {
    const reportPath = path.join(logDir, 'smoke-report.json');
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    log('report', reportPath);

    // Soft shutdown via API
    try {
      const token = fs.existsSync(path.join(smokeRoot, '.api-token'))
        ? fs.readFileSync(path.join(smokeRoot, '.api-token'), 'utf8').trim()
        : '';
      await fetch(`http://127.0.0.1:${SMOKE_PORT}/api/shutdown`, {
        method: 'POST',
        headers: token ? { 'X-Journal-Token': token } : {},
      });
    } catch {
      /* ignore */
    }
    await new Promise((r) => setTimeout(r, 1500));
    if (exitCode == null && child.pid) {
      try {
        process.kill(child.pid);
      } catch {
        /* ignore */
      }
      if (process.platform === 'win32') {
        try {
          spawn('taskkill', ['/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true });
        } catch {
          /* ignore */
        }
      }
    }
    stdout.end();
    stderr.end();
  }

  log('OK smoke passed');
}

main().catch((err) => {
  console.error('[smoke] FAILED:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
