/** Сессия профиля без импорта vault/backup — избегаем циклических зависимостей. */
let sessionProfileId: string | null = null;
let sessionUsername = '';

export function getSessionProfileId(): string | null {
  return sessionProfileId;
}

export function getSessionUsername(): string {
  return sessionUsername;
}

export function setSessionProfile(profileId: string | null, username = ''): void {
  sessionProfileId = profileId;
  sessionUsername = username;
}

export function clearSessionProfile(): void {
  sessionProfileId = null;
  sessionUsername = '';
}
