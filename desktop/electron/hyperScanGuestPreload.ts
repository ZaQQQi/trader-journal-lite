import { ipcRenderer } from 'electron';
import {
  fillLoginForm,
  findLoginForm,
  HYPERSCAN_SITE_ORIGIN,
  readLoginFieldValues,
} from './hyperScanDomAutofill.ts';

if (window.location.origin === HYPERSCAN_SITE_ORIGIN) {
  let formPresent = false;
  let throttleTimer: ReturnType<typeof setTimeout> | null = null;

  const notifyFormState = () => {
    const next = Boolean(findLoginForm(document));
    if (next === formPresent) return;
    formPresent = next;
    ipcRenderer.send('hyperscan:form-detected', { present: formPresent });
  };

  const scheduleCheck = () => {
    if (throttleTimer) return;
    throttleTimer = setTimeout(() => {
      throttleTimer = null;
      notifyFormState();
    }, 250);
  };

  document.addEventListener('DOMContentLoaded', notifyFormState);
  const observer = new MutationObserver(scheduleCheck);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener(
    'submit',
    (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form !== findLoginForm(document)) return;
      const { email, password } = readLoginFieldValues(form);
      ipcRenderer.send('hyperscan:login-submit', { email, password });
    },
    true,
  );

  ipcRenderer.on('hyperscan:fill', (_event, payload: { email?: string; password?: string }) => {
    const form = findLoginForm(document);
    if (!form || typeof payload.email !== 'string' || typeof payload.password !== 'string') return;
    fillLoginForm(form, payload.email, payload.password);
  });
}