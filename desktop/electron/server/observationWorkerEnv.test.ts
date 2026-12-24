import { describe, expect, it } from 'vitest';
import {
  buildObservationWorkerChildEnv,
  classifyObservationWorkerSpawnError,
  sanitizeNodeOptionsForWorker,
} from './observationWorkerEnv.ts';

describe('observationWorkerEnv', () => {
  it('strips --import tsx from NODE_OPTIONS', () => {
    expect(sanitizeNodeOptionsForWorker('--import tsx')).toBeUndefined();
    expect(sanitizeNodeOptionsForWorker('--import=tsx --max-old-space-size=512')).toBe(
      '--max-old-space-size=512',
    );
    expect(sanitizeNodeOptionsForWorker('--import tsx/esm/api')).toBeUndefined();
  });

  it('buildObservationWorkerChildEnv drops tsx loader inherited from desktop:dev', () => {
    const env = buildObservationWorkerChildEnv(
      {
        NODE_OPTIONS: '--import tsx',
        PATH: '/usr/bin',
        OTHER: '1',
        DESKTOP_DEV_MODE: '1',
        TJ_DESKTOP_API_PORT: '5201',
      },
      { appDir: 'C:\\tmp\\dev-obs', tokenFile: 'C:\\tmp\\dev-obs\\.api-token' },
    );
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.TJ_APP_DIR).toBe('C:\\tmp\\dev-obs');
    expect(env.TJ_TOKEN_FILE).toBe('C:\\tmp\\dev-obs\\.api-token');
    expect(env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(env.TJ_OBSERVATION_WORKER).toBe('1');
    expect(env.TJ_JOURNAL_API_PORT).toBe('5201');
    expect(env.OTHER).toBe('1');
  });

  it('classifies missing tsx package error', () => {
    expect(
      classifyObservationWorkerSpawnError(
        "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'tsx' imported from D:\\Progect\\x",
      ),
    ).toBe('missing_tsx_loader');
  });
});
