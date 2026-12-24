const SPLASH_MIN_MS = 600;
const splashStartedAt = Date.now();

export function hideAppSplash(): void {
  const el = document.getElementById('app-splash');
  if (!el || el.classList.contains('app-splash--hide')) return;

  const waitMs = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashStartedAt));
  window.setTimeout(() => {
    el.classList.add('app-splash--hide');
    window.setTimeout(() => el.remove(), 450);
  }, waitMs);
}
