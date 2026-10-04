import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { daemonEnv } from './daemon-env.ts';

const RESOURCES = String.raw`C:\Users\me\AppData\Local\Programs\Snipster\resources`;
const DATA = String.raw`C:\Users\me\AppData\Local\Snipster`;

describe('daemonEnv', () => {
  it('runs the installed app’s executable as Node and tells the daemon where its files are', () => {
    const env = daemonEnv({ resources: RESOURCES, dataDir: DATA, base: { Path: 'C:Windows' } });
    expect(env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(env.SNIPSTER_RESOURCES).toBe(RESOURCES);
  });

  it('puts the bundled tools first on the PATH, whatever its spelling', () => {
    const env = daemonEnv({ resources: RESOURCES, dataDir: DATA, base: { Path: 'C:Windows' } });
    expect(env.Path).toBe(`${join(RESOURCES, 'bin')};C:Windows`);
    expect(env.PATH).toBeUndefined();
  });

  it('keeps the worker’s Python and packages in the data folder, frozen to its lock file', () => {
    const env = daemonEnv({ resources: RESOURCES, dataDir: DATA, base: {} });
    expect(env).toMatchObject({
      UV_PROJECT_ENVIRONMENT: join(DATA, 'worker-env'),
      UV_PYTHON_INSTALL_DIR: join(DATA, 'python'),
      UV_PYTHON_PREFERENCE: 'only-managed',
      UV_FROZEN: '1',
    });
    // uv's own download cache is shared: a PC that already has PyTorch doesn't download it again.
    expect(env.UV_CACHE_DIR).toBeUndefined();
  });
});
