/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';
import {
  fillLoginForm,
  findLoginForm,
  readLoginFieldValues,
} from './hyperScanDomAutofill.ts';

describe('hyperScanDomAutofill', () => {
  it('finds login form with email and password fields', () => {
    document.body.innerHTML = `
      <form id="login">
        <input name="email" type="email" />
        <input type="password" />
      </form>
    `;
    const form = findLoginForm(document);
    expect(form?.id).toBe('login');
  });

  it('fills with input/change events for react-like inputs', () => {
    document.body.innerHTML = `
      <form>
        <input name="email" />
        <input type="password" />
      </form>
    `;
    const form = findLoginForm(document)!;
    const email = form.querySelector('input[name="email"]') as HTMLInputElement;
    const onInput = vi.fn();
    email.addEventListener('input', onInput);
    fillLoginForm(form, 'autofill-test@example.invalid', 'not-a-real-password');
    expect(email.value).toBe('autofill-test@example.invalid');
    expect(onInput).toHaveBeenCalled();
    const values = readLoginFieldValues(form);
    expect(values.password).toBe('not-a-real-password');
  });

  it('submit listener does not prevent default', () => {
    document.body.innerHTML = `
      <form id="f"><input name="email" /><input type="password" /></form>
    `;
    const form = document.getElementById('f') as HTMLFormElement;
    const handler = vi.fn((event: Event) => {
      expect(event.defaultPrevented).toBe(false);
    });
    document.addEventListener('submit', handler, true);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(handler).toHaveBeenCalled();
  });
});