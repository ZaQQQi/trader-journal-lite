import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type StartDevViteOptions = {
  vendorRoot: string;
  configPath: string;
  apiPort: number;
  bootstrap: string;
  host?: string;
  port?: number;
};

export function startDevVite(options: StartDevViteOptions): ChildProcess {
  const viteJs = path.join(options.vendorRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteJs)) {
    throw new Error(
      `Vite not found at ${viteJs}. From desktop/: npm run vendor:install`,
    );
  }

  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 5174;

  console.log(`[desktop] Vite UI → http://${host}:${port} (API proxy → :${options.apiPort})`);

  return spawn(
    process.execPath,
    [viteJs, '--config', options.configPath, '--host', host, '--port', String(port), '--strictPort'],
    {
      cwd: options.vendorRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        DESKTOP_DEV_MODE: '1',
        DESKTOP_API_PORT: String(options.apiPort),
        DESKTOP_UI_PORT: String(port),
        DESKTOP_BOOTSTRAP: options.bootstrap,
      },
      windowsHide: false,
    },
  );
}

export async function waitForDevServer(
  host: string,
  port: number,
  timeoutMs = 60_000,
): Promise<void> {
  const url = `http://${host}:${port}/`;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok || res.status === 304) return;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Vite UI did not respond on ${url}`);
}
