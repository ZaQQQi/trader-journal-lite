import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet, apiMutate, apiAuthHeaders, getApiToken } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiMutate: vi.fn(),
  apiAuthHeaders: vi.fn(async () => ({ 'X-Journal-Token': 'tok' })),
  getApiToken: vi.fn(() => 'tok' as string | null),
}));

vi.mock('@/apiClient', () => ({
  apiGet,
  apiMutate,
  apiAuthHeaders,
  getApiToken,
}));

import {
  deleteTradeAttachmentRemote,
  resolveTradeAttachmentSrc,
  uploadTradeAttachment,
} from '@/tradeAttachmentStore';

describe('tradeAttachmentStore authed helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiToken.mockReturnValue('tok');
    apiAuthHeaders.mockResolvedValue({ 'X-Journal-Token': 'tok' });
  });

  it('uploadTradeAttachment goes through apiMutate (authed helper)', async () => {
    apiMutate.mockResolvedValue({ ok: true, status: 204 });
    const bytes = new Uint8Array([1, 2, 3]);
    await uploadTradeAttachment({
      id: 'abcdefghijklmnop',
      name: 'a.png',
      mime: 'image/png',
      bytes,
    });
    expect(apiAuthHeaders).toHaveBeenCalled();
    expect(apiMutate).toHaveBeenCalledWith(
      '/api/trade-attachments',
      expect.stringContaining('"id":"abcdefghijklmnop"'),
    );
  });

  it('refuses upload when API token is missing', async () => {
    getApiToken.mockReturnValue(null);
    await expect(
      uploadTradeAttachment({
        id: 'abcdefghijklmnop',
        name: 'a.png',
        mime: 'image/png',
        bytes: new Uint8Array([1]),
      }),
    ).rejects.toThrow(/missing X-Journal-Token/i);
    expect(apiMutate).not.toHaveBeenCalled();
  });

  it('resolveTradeAttachmentSrc uses apiGet and returns blob URL', async () => {
    const blob = new Blob([new Uint8Array([9, 9])], { type: 'image/png' });
    apiGet.mockResolvedValue({ ok: true, status: 200, blob: async () => blob });
    const src = await resolveTradeAttachmentSrc('abcdefghijklmnop', 'thumb');
    expect(apiGet).toHaveBeenCalledWith('/api/trade-attachments/abcdefghijklmnop/thumb');
    expect(src.startsWith('blob:')).toBe(true);
    URL.revokeObjectURL(src);
  });

  it('deleteTradeAttachmentRemote uses apiMutate DELETE', async () => {
    apiMutate.mockResolvedValue({ ok: true, status: 204 });
    await deleteTradeAttachmentRemote('abcdefghijklmnop');
    expect(apiMutate).toHaveBeenCalledWith(
      '/api/trade-attachments/abcdefghijklmnop',
      null,
      'DELETE',
    );
  });
});
