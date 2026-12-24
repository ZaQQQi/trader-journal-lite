export const HYPERSCAN_SITE_ORIGIN = 'https://hyperscan.online';

export function findLoginForm(doc: Document): HTMLFormElement | null {
  const forms = doc.querySelectorAll('form');
  for (const form of forms) {
    if (!(form instanceof HTMLFormElement)) continue;
    const password = form.querySelector('input[type="password"]');
    if (!password) continue;
    const email =
      form.querySelector('input[name="email"]') ??
      form.querySelector('input[type="email"]') ??
      form.querySelector('input[autocomplete="username"]');
    if (email) return form;
  }
  return null;
}

export function readLoginFieldValues(form: HTMLFormElement): { email: string; password: string } {
  const passwordEl = form.querySelector('input[type="password"]') as HTMLInputElement | null;
  const emailEl = (form.querySelector('input[name="email"]') ??
    form.querySelector('input[type="email"]') ??
    form.querySelector('input[autocomplete="username"]')) as HTMLInputElement | null;
  return {
    email: emailEl?.value ?? '',
    password: passwordEl?.value ?? '',
  };
}

export function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const setter = descriptor?.set;
  if (setter) {
    setter.call(input, value);
  } else {
    input.value = value;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export function fillLoginForm(form: HTMLFormElement, email: string, password: string): void {
  const passwordEl = form.querySelector('input[type="password"]') as HTMLInputElement | null;
  const emailEl = (form.querySelector('input[name="email"]') ??
    form.querySelector('input[type="email"]') ??
    form.querySelector('input[autocomplete="username"]')) as HTMLInputElement | null;
  if (emailEl) setNativeInputValue(emailEl, email);
  if (passwordEl) setNativeInputValue(passwordEl, password);
}