export type StoredAsterCredentials = {
  user: string;
  signer: string;
  privateKey: string;
};

const EMPTY: StoredAsterCredentials = { user: '', signer: '', privateKey: '' };

let sessionCreds: StoredAsterCredentials = { ...EMPTY };

export function setSessionAsterCredentials(creds: StoredAsterCredentials | null | undefined): void {
  if (!creds || typeof creds !== 'object') {
    sessionCreds = { ...EMPTY };
    return;
  }
  sessionCreds = {
    user: typeof creds.user === 'string' ? creds.user.trim().toLowerCase() : '',
    signer: typeof creds.signer === 'string' ? creds.signer.trim().toLowerCase() : '',
    privateKey: typeof creds.privateKey === 'string' ? creds.privateKey.trim() : '',
  };
}

export function getSessionAsterCredentials(): StoredAsterCredentials {
  return sessionCreds;
}

export function clearSessionAsterCredentials(): void {
  sessionCreds = { ...EMPTY };
}
