import { describe, expect, it, vi } from 'vitest';
import { resolveCloseBehaviorAction, safeWindowTitle } from './mainClosePolicy.ts';

describe('main close policy', () => {
  it('routes ask/tray/quit without throwing', () => {
    expect(resolveCloseBehaviorAction('ask')).toBe('dialog');
    expect(resolveCloseBehaviorAction('tray')).toBe('tray');
    expect(resolveCloseBehaviorAction('quit')).toBe('quit');
  });

  it('asks for confirmation in ask mode', () => {
    const showDialog = vi.fn(() => 'dialog');
    expect(resolveCloseBehaviorAction('ask') === 'dialog' ? showDialog() : null).toBe('dialog');
    expect(showDialog).toHaveBeenCalledOnce();
  });

  it('returns empty title for a destroyed window', () => {
    const destroyed = { isDestroyed: () => true, getTitle: vi.fn(() => 'should not read') };
    expect(safeWindowTitle(destroyed)).toBe('');
    expect(destroyed.getTitle).not.toHaveBeenCalled();
  });

  it('returns empty title when getTitle throws', () => {
    expect(safeWindowTitle({
      isDestroyed: () => false,
      getTitle: () => {
        throw new Error('window gone');
      },
    })).toBe('');
  });
});
