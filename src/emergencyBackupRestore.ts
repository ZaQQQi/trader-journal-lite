import {
  applyBrowserLocalStorageSnapshot,
} from '@/emergencyBrowserSnapshot';
import { applyAppDataBackup, parseAppDataBackup, type AppDataBackup } from '@/appDataBackup';
import { notifyAppDataRestored } from '@/journalChartsStorage';
import {
  loadNotepadDocumentLocal,
  parseNotepadDocument,
  parseNotepadEntries,
  parseNotepadSections,
  persistNotepad,
  NOTEPAD_STORAGE_KEY,
} from '@/notepadStorage';
import {
  findProfileByUsername,
  resealProfileVault,
  setupProfile,
  unlockProfileDetailed,
  verifyBackupIntegrityWithPassword,
} from '@/profileVault';

type RestoreMessages = {
  wrongPassword: string;
  vaultResealFailed: string;
  integrityFailed: string;
  integrityMismatchConfirm: string;
  unsignedConfirm: string;
  profileCreateFailed: string;
  passwordTooShort: string;
};

export type EmergencyRestoreResult =
  | { ok: true; mode: 'unlocked' }
  | { ok: true; mode: 'created'; recoveryCode: string; username: string }
  | { ok: false; error: string };

function applyNotepadFromArchive(input: {
  browserStorage: Record<string, string>;
  notepadEntries?: unknown;
  backup?: AppDataBackup;
}): void {
  if (input.backup?.notepadEntries !== undefined) {
    const current = loadNotepadDocumentLocal();
    void persistNotepad({
      sections:
        input.backup.notepadSections !== undefined
          ? parseNotepadSections(input.backup.notepadSections)
          : current.sections,
      entries: parseNotepadEntries(input.backup.notepadEntries),
    });
    return;
  }

  if (input.notepadEntries !== undefined) {
    void persistNotepad(parseNotepadDocument(
      Array.isArray(input.notepadEntries)
        ? { sections: loadNotepadDocumentLocal().sections, entries: input.notepadEntries }
        : input.notepadEntries,
    ));
    return;
  }

  const raw = input.browserStorage[NOTEPAD_STORAGE_KEY];
  if (raw) {
    void persistNotepad(parseNotepadDocument(raw));
  }
}

async function applyArchiveAppData(input: {
  profileId: string;
  password: string;
  appDataBackupJson?: string;
  messages: RestoreMessages;
}): Promise<{ ok: true; backup?: AppDataBackup } | { ok: false; error: string }> {
  if (!input.appDataBackupJson?.trim()) {
    return { ok: true };
  }

  const parsed = parseAppDataBackup(input.appDataBackupJson);
  if (parsed.error || !parsed.backup) {
    return { ok: false, error: parsed.error ?? input.messages.vaultResealFailed };
  }

  applyAppDataBackup(parsed.backup);

  const reseal = await resealProfileVault(input.profileId, input.password, parsed.backup);
  if (!reseal.ok) {
    return { ok: false, error: input.messages.vaultResealFailed };
  }

  return { ok: true, backup: parsed.backup };
}

async function unlockExistingProfile(
  username: string,
  password: string,
  messages: RestoreMessages,
): Promise<
  | { ok: true; profileId: string }
  | { ok: false; error: string }
> {
  const profile = findProfileByUsername(username);
  if (!profile) {
    return { ok: false, error: messages.profileCreateFailed };
  }

  const unlock = await unlockProfileDetailed(profile.id, password);
  if (!unlock.ok) {
    return {
      ok: false,
      error:
        unlock.reason === 'vault_unreadable'
          ? messages.vaultResealFailed
          : messages.wrongPassword,
    };
  }

  return { ok: true, profileId: profile.id };
}

export async function restoreFromEmergencyArchive(input: {
  username: string;
  password: string;
  browserStorage: Record<string, string>;
  notepadEntries?: unknown;
  appDataBackupJson?: string;
  messages: RestoreMessages;
}): Promise<EmergencyRestoreResult> {
  const username = input.username.trim();
  if (!username) return { ok: false, error: 'Укажите логин' };
  if (!input.password) return { ok: false, error: 'Укажите пароль' };

  applyBrowserLocalStorageSnapshot(input.browserStorage);

  const profile = findProfileByUsername(username);
  if (profile) {
    const unlocked = await unlockExistingProfile(username, input.password, input.messages);
    if (!unlocked.ok) {
      return { ok: false, error: unlocked.error };
    }

    const applied = await applyArchiveAppData({
      profileId: unlocked.profileId,
      password: input.password,
      appDataBackupJson: input.appDataBackupJson,
      messages: input.messages,
    });
    if (!applied.ok) {
      return { ok: false, error: applied.error };
    }

    applyNotepadFromArchive({
      browserStorage: input.browserStorage,
      notepadEntries: input.notepadEntries,
      backup: applied.backup,
    });
    notifyAppDataRestored();
    return { ok: true, mode: 'unlocked' };
  }

  if (input.password.length < 8) {
    return { ok: false, error: input.messages.passwordTooShort };
  }

  return {
    ok: false,
    error:
      'Профиль не найден в восстановленной копии. Проверьте логин или используйте старый JSON-backup.',
  };
}

export async function restoreFromEmergencyBackup(input: {
  username: string;
  password: string;
  backup: AppDataBackup;
  messages: RestoreMessages;
}): Promise<EmergencyRestoreResult> {
  const username = input.username.trim();
  if (!username) return { ok: false, error: 'Укажите логин' };
  if (!input.password) return { ok: false, error: 'Укажите пароль' };

  const profile = findProfileByUsername(username);

  if (!profile) {
    if (input.password.length < 8) {
      return { ok: false, error: input.messages.passwordTooShort };
    }
    if (!input.backup.integrity) {
      const proceed = window.confirm(input.messages.unsignedConfirm);
      if (!proceed) return { ok: false, error: 'Восстановление отменено' };
    }

    try {
      const created = await setupProfile({
        username,
        password: input.password,
        initialData: input.backup,
      });
      return {
        ok: true,
        mode: 'created',
        recoveryCode: created.recoveryCode,
        username,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : input.messages.profileCreateFailed,
      };
    }
  }

  const integrity = await verifyBackupIntegrityWithPassword(profile.id, input.password, input.backup);
  if (integrity === 'tampered') {
    const proceed = window.confirm(input.messages.integrityMismatchConfirm);
    if (!proceed) return { ok: false, error: input.messages.integrityFailed };
  } else if (integrity === 'unsigned') {
    const proceed = window.confirm(input.messages.unsignedConfirm);
    if (!proceed) return { ok: false, error: 'Восстановление отменено' };
  } else if (integrity === 'wrong_password') {
    return { ok: false, error: input.messages.wrongPassword };
  }

  const reseal = await resealProfileVault(profile.id, input.password, input.backup);
  if (!reseal.ok) {
    if (reseal.reason === 'wrong_password') {
      return { ok: false, error: input.messages.wrongPassword };
    }
    return { ok: false, error: input.messages.vaultResealFailed };
  }

  const unlocked = await unlockExistingProfile(username, input.password, input.messages);
  if (!unlocked.ok) {
    return { ok: false, error: unlocked.error };
  }

  applyNotepadFromArchive({ browserStorage: {}, backup: input.backup });
  notifyAppDataRestored();
  return { ok: true, mode: 'unlocked' };
}
