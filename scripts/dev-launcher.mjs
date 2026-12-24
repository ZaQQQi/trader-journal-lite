import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.TJ_DEV_PORT || 5179);
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const vite = spawn(process.execPath, [viteBin], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
  windowsHide: false,
});

let seenHeartbeat = false;
let stopping = false;

function stopDev(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(poll);
  if (!vite.killed) {
    vite.kill();
  }
  process.exit(code);
}

const poll = setInterval(async () => {
  if (vite.exitCode != null) {
    stopDev(vite.exitCode ?? 0);
    return;
  }

  try {
    const res = await fetch(`http://localhost:${port}/api/launcher-heartbeat`);
    const data = await res.json();
    // Фон/throttle: heartbeat может приходить редко. Не гасим живой журнал за секунды.
    if (data.active && data.ageMs != null && data.ageMs < 180_000) {
      seenHeartbeat = true;
      return;
    }
    if (seenHeartbeat && data.ageMs != null && data.ageMs >= 180_000) {
      stopDev(0);
    }
  } catch {
    if (seenHeartbeat) {
      stopDev(0);
    }
  }
}, 1000);

vite.on('exit', (code) => {
  stopDev(code ?? 0);
});

process.on('SIGINT', () => stopDev(0));
process.on('SIGTERM', () => stopDev(0));
