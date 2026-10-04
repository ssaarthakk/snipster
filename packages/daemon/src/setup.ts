// First-run setup of the installed app (Phase 12). yt-dlp is copied to the data folder (where it
// can update itself), uv builds the Python worker there from the shipped lock file (several GB:
// PyTorch with CUDA), and the worker checks itself. Jobs wait until it is ready. It runs again only
// when the lock file changes, i.e. after an app update that changed the worker.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Runner, runChecked } from '@snipster/core';
import { type DaemonEvent, SETUP_READY, type SetupState } from '@snipster/shared';

export type SetupDeps = {
  readonly run: Runner;
  // The installed app's resources folder; null while developing (nothing to set up).
  readonly resources: string | null;
  readonly dataDir: string;
  readonly publish: (event: DaemonEvent) => void;
  readonly onReady: () => void;
};

const SYNC_TIMEOUT_MS = 4 * 60 * 60_000;
const CHECK_TIMEOUT_MS = 15 * 60_000;

const lockHash = async (resources: string) =>
  createHash('sha256')
    .update(await readFile(join(resources, 'worker', 'uv.lock')))
    .digest('hex');

// Holds the hash of the lock file the worker was built from.
const markerPath = (dataDir: string) => join(dataDir, 'setup-lock.txt');

async function alreadyDone(dataDir: string, resources: string): Promise<boolean> {
  const marker = markerPath(dataDir);
  return existsSync(marker) && (await readFile(marker, 'utf8')) === (await lockHash(resources));
}

async function copyYtDlp(resources: string, dataDir: string) {
  const target = join(dataDir, 'bin', 'yt-dlp.exe');
  if (!existsSync(target)) {
    await mkdir(join(dataDir, 'bin'), { recursive: true });
    await copyFile(join(resources, 'bin', 'yt-dlp.exe'), target);
  }
}

export function createSetup(deps: SetupDeps) {
  let state: SetupState = deps.resources
    ? { status: 'installing', step: null, detail: null }
    : SETUP_READY;
  const set = (next: SetupState) => {
    state = next;
    deps.publish({ type: 'setup', state });
  };
  const steps = async (resources: string) => {
    const worker = join(resources, 'worker');
    set({ status: 'installing', step: 'tools', detail: null });
    await copyYtDlp(resources, deps.dataDir);
    set({ status: 'installing', step: 'worker', detail: null });
    const onLine = (line: string) => set({ status: 'installing', step: 'worker', detail: line });
    // Frozen to the shipped lock file by UV_FROZEN (the app's daemon-env.ts).
    const sync = ['sync', '--directory', worker, '--group', 'ml'];
    await runChecked(deps.run, 'uv', sync, { timeoutMs: SYNC_TIMEOUT_MS, onLine });
    set({ status: 'installing', step: 'check', detail: null });
    const doctor = ['run', '--directory', worker, '--group', 'ml', 'snipster-worker', 'doctor'];
    await runChecked(deps.run, 'uv', doctor, { timeoutMs: CHECK_TIMEOUT_MS });
    await writeFile(markerPath(deps.dataDir), await lockHash(resources));
  };
  // One run at a time: a second call while it runs (a quick double "Try again") waits for it.
  let running: Promise<void> | null = null;
  const run = async () => {
    try {
      const { resources } = deps;
      if (resources && !(await alreadyDone(deps.dataDir, resources))) {
        await steps(resources);
      }
      set(SETUP_READY);
      deps.onReady();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      set({ ...state, status: 'failed', detail });
    }
  };
  const start = () => {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };
  return { state: () => state, start };
}
