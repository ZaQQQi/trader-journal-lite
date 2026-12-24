import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type WindowControlAction = 'minimize' | 'maximize' | 'restore' | 'capture';

function resolveScript(): string {
  const fromCwd = path.join(process.cwd(), 'scripts', 'window-control.ps1');
  if (fs.existsSync(fromCwd)) return fromCwd;
  if (typeof __dirname === 'string') {
    const fromDirname = path.resolve(__dirname, '..', 'scripts', 'window-control.ps1');
    if (fs.existsSync(fromDirname)) return fromDirname;
  }
  return fromCwd;
}

let helper: ChildProcess | null = null;
let helperReady = false;
const pending: string[] = [];

function writeLine(line: string): void {
  if (helperReady && helper?.stdin && helper.exitCode === null) {
    helper.stdin.write(line);
    return;
  }
  pending.push(line);
}

function flushPending(): void {
  while (pending.length > 0 && helperReady && helper?.stdin && helper.exitCode === null) {
    const next = pending.shift();
    if (next) helper.stdin.write(next);
  }
}

function startHelper(script: string): void {
  if (process.platform !== 'win32') return;
  if (helper && helper.exitCode === null) return;

  helperReady = false;
  helper = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { ...process.env, JOURNAL_WINDOW_HELPER: '1' },
    },
  );

  helper.stdout?.setEncoding('utf8');
  helper.stdout?.on('data', (chunk: string) => {
    if (typeof chunk === 'string' && chunk.includes('READY')) {
      helperReady = true;
      flushPending();
    }
  });

  const clear = () => {
    helperReady = false;
    helper = null;
  };
  helper.on('exit', clear);
  helper.on('error', clear);
}

export function ensureWindowControlHelper(): void {
  if (process.platform !== 'win32') return;
  const script = resolveScript();
  if (!fs.existsSync(script)) return;
  startHelper(script);
}

export function applyWindowControl(
  action: WindowControlAction,
  title = '',
  bounds?: { width?: number; height?: number; x?: number; y?: number; maximized?: boolean },
): void {
  if (process.platform !== 'win32') return;
  const script = resolveScript();
  if (!fs.existsSync(script)) return;

  startHelper(script);
  writeLine(
    `${JSON.stringify({
      action,
      titleB64: Buffer.from(title, 'utf8').toString('base64'),
      ...(bounds ?? {}),
    })}\n`,
  );
}