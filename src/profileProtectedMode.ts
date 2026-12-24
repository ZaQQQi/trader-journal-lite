const PROFILE_PROTECTED_KEY = 'trade-journal:profile-protected:v1';

export function enableProfileProtectedMode(): void {
  localStorage.setItem(PROFILE_PROTECTED_KEY, '1');
}

export function disableProfileProtectedMode(): void {
  localStorage.removeItem(PROFILE_PROTECTED_KEY);
}

export function isProfileProtectedMode(): boolean {
  return localStorage.getItem(PROFILE_PROTECTED_KEY) === '1';
}
