/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { isPdfAttachment, todayIsoDate } from '@/notepad/notepadViewHelpers';

describe('notepadViewHelpers', () => {
  it('todayIsoDate returns YYYY-MM-DD', () => {
    expect(todayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('isPdfAttachment detects mime and extension', () => {
    expect(
      isPdfAttachment({
        id: '1',
        name: 'a.pdf',
        mime: 'application/pdf',
        dataUrl: '',
        size: 1,
        addedAt: '',
      }),
    ).toBe(true);
    expect(
      isPdfAttachment({
        id: '2',
        name: 'note.PDF',
        mime: 'application/octet-stream',
        dataUrl: '',
        size: 1,
        addedAt: '',
      }),
    ).toBe(true);
    expect(
      isPdfAttachment({
        id: '3',
        name: 'pic.png',
        mime: 'image/png',
        dataUrl: '',
        size: 1,
        addedAt: '',
      }),
    ).toBe(false);
  });
});
