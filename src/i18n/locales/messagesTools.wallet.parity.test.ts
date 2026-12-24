import { describe, expect, it } from 'vitest';
import { messagesTools as ru } from './ru/messagesTools';
import { messagesTools as en } from './en/messagesTools';

describe('messagesTools wallet i18n parity', () => {
  it('ru and en have the same observation.wallet* keys', () => {
    const ruKeys = Object.keys(ru).filter((k) => k.startsWith('wallet'));
    const enKeys = Object.keys(en).filter((k) => k.startsWith('wallet'));
    expect(ruKeys.sort()).toEqual(enKeys.sort());
  });
});