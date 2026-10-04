import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Runner } from '@snipster/core';
import { type DaemonEvent, SETUP_READY, type SetupState } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { createSetup } from './setup.ts';

// An installed app's resources (the worker's lock file and yt-dlp) and an empty data folder; uv
// answers each command from `codes` (0 unless given) and prints `lines` while syncing.
async function installed(codes: Record<string, number> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'snipster-setup-'));
  const resources = join(root, 'resources');
  await mkdir(join(resources, 'worker'), { recursive: true });
  await mkdir(join(resources, 'bin'), { recursive: true });
  await writeFile(join(resources, 'worker', 'uv.lock'), 'lock v1');
  await writeFile(join(resources, 'bin', 'yt-dlp.exe'), 'yt-dlp');
  const calls: string[] = [];
  const run: Runner = async (_command, args, options) => {
    const what = args[0] === 'sync' ? 'sync' : 'doctor';
    calls.push(what);
    if (what === 'sync') {
      options?.onLine?.('Downloading torch (2.4GiB)');
    }
    const code = codes[what] ?? 0;
    return { code, stdout: '', stderr: code ? `${what} broke: no space left` : '' };
  };
  const events: SetupState[] = [];
  let readied = 0;
  const deps = {
    run,
    resources,
    dataDir: join(root, 'data'),
    publish: (event: DaemonEvent) => {
      if (event.type === 'setup') {
        events.push(event.state);
      }
    },
    onReady: () => {
      readied += 1;
    },
  };
  return { deps, calls, events, readied: () => readied, resources };
}

describe('first-run setup', () => {
  it('is ready at once while developing (no installed resources)', async () => {
    const { deps, calls } = await installed();
    const setup = createSetup({ ...deps, resources: null });
    await setup.start();
    expect(setup.state()).toEqual(SETUP_READY);
    expect(calls).toEqual([]);
  });

  it('copies yt-dlp, builds the worker and checks it, then lets jobs run', async () => {
    const { deps, calls, events, readied } = await installed();
    const setup = createSetup(deps);
    await setup.start();
    expect(existsSync(join(deps.dataDir, 'bin', 'yt-dlp.exe'))).toBe(true);
    expect(calls).toEqual(['sync', 'doctor']);
    // Each step once (uv's progress lines repeat the worker step).
    const steps = events
      .map((e) => `${e.status} ${e.step}`)
      .filter((step, i, all) => step !== all[i - 1]);
    expect(steps).toEqual([
      'installing tools',
      'installing worker',
      'installing check',
      'ready null',
    ]);
    expect(readied()).toBe(1);
  });

  it('shows uv’s progress while it builds the worker', async () => {
    const { deps, events } = await installed();
    await createSetup(deps).start();
    expect(events).toContainEqual({
      status: 'installing',
      step: 'worker',
      detail: 'Downloading torch (2.4GiB)',
    });
  });

  it('says why it failed, and keeps jobs waiting until a retry works', async () => {
    const { deps, readied } = await installed({ doctor: 1 });
    const setup = createSetup(deps);
    await setup.start();
    expect(setup.state()).toMatchObject({ status: 'failed', step: 'check' });
    expect(setup.state().detail).toContain('no space left');
    expect(readied()).toBe(0);
  });

  it('runs once, and again only when the worker’s lock file changes (an app update)', async () => {
    const { deps, calls, resources } = await installed();
    await createSetup(deps).start();
    await createSetup(deps).start();
    expect(calls).toEqual(['sync', 'doctor']);
    await writeFile(join(resources, 'worker', 'uv.lock'), 'lock v2');
    await createSetup(deps).start();
    expect(calls).toEqual(['sync', 'doctor', 'sync', 'doctor']);
  });

  it('shows a broken install as failed instead of crashing (its lock file went missing)', async () => {
    const { deps, resources } = await installed();
    await createSetup(deps).start();
    await rm(join(resources, 'worker', 'uv.lock'));
    const setup = createSetup(deps);
    await setup.start();
    expect(setup.state().status).toBe('failed');
  });

  it('starts only one install at a time, however often it is asked', async () => {
    const { deps, calls } = await installed();
    const setup = createSetup(deps);
    await Promise.all([setup.start(), setup.start()]);
    expect(calls).toEqual(['sync', 'doctor']);
  });
});
