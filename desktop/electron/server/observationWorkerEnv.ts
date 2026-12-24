/**
 * desktop:dev sets NODE_OPTIONS=--import tsx for Electron main (tsx lives under desktop/).
 * The detached observationWorker runs with system Node + --experimental-strip-types and
 * must NOT inherit that loader — worktree root has no tsx package.
 */

/** Strip tsx / electron-only loaders from NODE_OPTIONS for the observation worker child. */
export function sanitizeNodeOptionsForWorker(raw: string | undefined | null): string | undefined {
  if (raw == null) return undefined;
  let next = String(raw);
  // --import tsx, --import=tsx, --import tsx/esm/api, quoted variants
  next = next.replace(/(^|\s)--import(?:=|\s+)(?:"[^"]*tsx[^"]*"|'[^']*tsx[^']*'|tsx\S*)/gi, ' ');
  // -r tsx / --require tsx
  next = next.replace(/(^|\s)(?:-r|--require)(?:=|\s+)(?:"[^"]*tsx[^"]*"|'[^']*tsx[^']*'|tsx\S*)/gi, ' ');
  next = next.replace(/\s+/g, ' ').trim();
  return next.length > 0 ? next : undefined;
}

export function buildObservationWorkerChildEnv(
  parentEnv: NodeJS.ProcessEnv,
  options: { appDir: string; tokenFile?: string },
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...parentEnv };
  const cleaned = sanitizeNodeOptionsForWorker(env.NODE_OPTIONS);
  if (cleaned) env.NODE_OPTIONS = cleaned;
  else delete env.NODE_OPTIONS;

  // Child is plain Node, not a second Electron window.
  env.ELECTRON_RUN_AS_NODE = '1';
  env.TJ_APP_DIR = options.appDir;
  if (options.tokenFile) env.TJ_TOKEN_FILE = options.tokenFile;
  // Own process marker: must not open GramJS QR session (API/Electron holds it).
  env.TJ_OBSERVATION_WORKER = '1';
  // Loopback API port for telegram-channels tick delegation.
  const apiPort =
    parentEnv.TJ_DESKTOP_API_PORT?.trim() ||
    parentEnv.TJ_JOURNAL_API_PORT?.trim() ||
    (parentEnv.DESKTOP_DEV_MODE === '1' ? '5189' : '5179');
  env.TJ_JOURNAL_API_PORT = apiPort;
  env.TJ_DESKTOP_API_PORT = apiPort;
  return env;
}

/** Map stderr snippets to stable error codes (never include paths with secrets). */
export function classifyObservationWorkerSpawnError(text: string): string {
  const t = text.toLowerCase();
  if (t.includes("cannot find package 'tsx'") || t.includes('cannot find package "tsx"')) {
    return 'missing_tsx_loader';
  }
  if (t.includes('err_module_not_found')) return 'module_not_found';
  if (t.includes('eacces') || t.includes('eperm')) return 'permission_denied';
  if (t.includes('spawn_failed') || t.includes('enoent')) return 'spawn_failed';
  return 'worker_exit';
}

export function observationWorkerErrorMessageRu(code: string): string {
  switch (code) {
    case 'missing_tsx_loader':
      return 'Сборщик Observation не запустился: унаследован loader tsx, которого нет в worktree. Исправьте окружение worker (без --import tsx).';
    case 'module_not_found':
      return 'Сборщик Observation не запустился: не найден модуль Node. Проверьте зависимости worktree.';
    case 'spawn_failed':
      return 'Не удалось запустить observationWorker (node не найден или отказ spawn).';
    case 'permission_denied':
      return 'Нет прав на запуск observationWorker.';
    case 'restart_limit':
      return 'observationWorker падает при старте — перезапуски остановлены. Смотрите лог desktop:dev.';
    default:
      return 'observationWorker не активен (ошибка запуска).';
  }
}
