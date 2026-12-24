export type ObservationBackupMode = 'youtube' | 'watchdog' | 'telegram';

export type ObservationBackupRequest = {
  mode: ObservationBackupMode;
  appDir: string | null;
};

/**
 * Parse CLI flags for AV-safe scheduled-task mode.
 * Supports:
 *   --observation-backup=youtube|watchdog|telegram
 *   --observation-backup youtube|watchdog|telegram
 *   --app-dir=<path> | --app-dir <path>
 */
function isBackupMode(raw: string): raw is ObservationBackupMode {
  return raw === 'youtube' || raw === 'watchdog' || raw === 'telegram';
}

export function parseObservationBackupArgv(
  argv: readonly string[],
): ObservationBackupRequest | null {
  let mode: ObservationBackupMode | null = null;
  let appDir: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--observation-backup=')) {
      const raw = arg.slice('--observation-backup='.length).trim().toLowerCase();
      if (isBackupMode(raw)) mode = raw;
      continue;
    }
    if (arg === '--observation-backup') {
      const next = (argv[i + 1] ?? '').trim().toLowerCase();
      if (isBackupMode(next)) {
        mode = next;
        i += 1;
      }
      continue;
    }
    if (arg.startsWith('--app-dir=')) {
      const raw = arg.slice('--app-dir='.length).trim().replace(/^"|"$/g, '');
      if (raw) appDir = raw;
      continue;
    }
    if (arg === '--app-dir') {
      const next = (argv[i + 1] ?? '').trim().replace(/^"|"$/g, '');
      if (next && !next.startsWith('-')) {
        appDir = next;
        i += 1;
      }
    }
  }

  if (!mode) return null;
  return { mode, appDir };
}

/** Build Scheduled Task Arguments string (no powershell / EncodedCommand). */
export function buildObservationBackupTaskArguments(options: {
  mode: ObservationBackupMode;
  appDir: string;
}): string {
  const appDir = options.appDir.trim();
  const quotedDir = appDir.includes(' ') ? `"${appDir}"` : appDir;
  return `--observation-backup=${options.mode} --app-dir=${quotedDir}`;
}

export function assertBackupTaskActionAvSafe(action: {
  execute: string;
  arguments: string;
}): void {
  const exe = action.execute.toLowerCase();
  const args = action.arguments.toLowerCase();
  const blob = `${exe}\n${args}`;
  if (blob.includes('powershell')) {
    throw new Error('backup task action must not use powershell');
  }
  if (blob.includes('encodedcommand')) {
    throw new Error('backup task action must not use EncodedCommand');
  }
  if (blob.includes('-windowstyle') && blob.includes('hidden')) {
    throw new Error('backup task action must not use -WindowStyle Hidden');
  }
  if (blob.includes('executionpolicy') && blob.includes('bypass')) {
    throw new Error('backup task action must not use -ExecutionPolicy Bypass');
  }
  if (/\.vbs\b|wscript|mshta|\bcmd\.exe\b|\bcmd\s+\/c\b/.test(blob)) {
    throw new Error('backup task action must not use script-host wrappers');
  }
}
