import { describe, expect, it } from 'vitest';
import { messagesTools as ruRoot } from './ru/messagesTools';
import { messagesTools as enRoot } from './en/messagesTools';

describe('messagesTools tgChannelErr i18n parity', () => {
  it('ru and en have the same observation.tgChannelErr_* keys', () => {
    const ru = ruRoot.observation;
    const en = enRoot.observation;
    const ruKeys = Object.keys(ru).filter((k) => k.startsWith('tgChannelErr_'));
    const enKeys = Object.keys(en).filter((k) => k.startsWith('tgChannelErr_'));
    expect(ruKeys.sort()).toEqual(enKeys.sort());
    expect(ru.tgChannelErr_not_in_dialogs.length).toBeGreaterThan(10);
    expect(en.tgChannelErr_not_in_dialogs.length).toBeGreaterThan(10);
  });
});