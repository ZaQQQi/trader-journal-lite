const TICK_MS = 1000;

type PollTask = {
  intervalMs: number;
  enabled: boolean;
  callback: () => void;
  lastRun: number;
  showDebounceMs: number;
  showTimer?: number;
};

let tickTimer: number | null = null;
let visibilityListenerAttached = false;
const tasks = new Map<number, PollTask>();
let nextTaskId = 1;

function stopTick(): void {
  if (tickTimer == null) return;
  window.clearInterval(tickTimer);
  tickTimer = null;
}

function ensureTick(): void {
  if (tickTimer != null || tasks.size === 0) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  tickTimer = window.setInterval(() => runDueTasks(Date.now()), TICK_MS);
}

function attachVisibilityListener(): void {
  if (visibilityListenerAttached || typeof document === 'undefined') return;
  visibilityListenerAttached = true;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopTick();
      for (const task of tasks.values()) {
        if (task.showTimer != null) {
          window.clearTimeout(task.showTimer);
          task.showTimer = undefined;
        }
      }
      return;
    }

    const now = Date.now();
    for (const task of tasks.values()) {
      if (!task.enabled) continue;
      if (task.showTimer != null) {
        window.clearTimeout(task.showTimer);
        task.showTimer = undefined;
      }
      const due = now - task.lastRun >= task.intervalMs;
      if (!due) continue;
      const runDue = () => {
        task.lastRun = Date.now();
        if (!document.hidden && task.enabled) task.callback();
      };
      if (task.showDebounceMs <= 0) {
        runDue();
        continue;
      }
      task.showTimer = window.setTimeout(() => {
        task.showTimer = undefined;
        runDue();
      }, task.showDebounceMs);
    }
    ensureTick();
  });
}

function runDueTasks(now: number): void {
  if (typeof document !== 'undefined' && document.hidden) return;
  for (const task of tasks.values()) {
    if (!task.enabled) continue;
    if (now - task.lastRun >= task.intervalMs) {
      task.lastRun = now;
      task.callback();
    }
  }
}

function stopTickIfIdle(): void {
  if (tasks.size > 0) return;
  stopTick();
}

export type PollTaskOptions = {
  intervalMs: number;
  enabled?: boolean;
  callback: () => void;
  showDebounceMs?: number;
};

export function registerPollTask(options: PollTaskOptions): () => void {
  attachVisibilityListener();
  const id = nextTaskId++;
  tasks.set(id, {
    intervalMs: options.intervalMs,
    enabled: options.enabled ?? true,
    callback: options.callback,
    lastRun: Date.now(),
    showDebounceMs: options.showDebounceMs ?? 1_500,
  });
  ensureTick();
  return () => {
    const task = tasks.get(id);
    if (task?.showTimer != null) window.clearTimeout(task.showTimer);
    tasks.delete(id);
    stopTickIfIdle();
  };
}

/** Test helper */
export function resetPollSchedulerForTests(): void {
  stopTick();
  for (const task of tasks.values()) {
    if (task.showTimer != null) window.clearTimeout(task.showTimer);
  }
  tasks.clear();
}

export function getPollTaskCountForTests(): number {
  return tasks.size;
}
