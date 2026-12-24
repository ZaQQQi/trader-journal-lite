import { apiMutate } from '@/apiClient';

export async function wipeLocalDataFiles(): Promise<void> {
  try {
    await apiMutate('/api/wipe-local-data');
  } catch {
    /* dev server offline */
  }
}
