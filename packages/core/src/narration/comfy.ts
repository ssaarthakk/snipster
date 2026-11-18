// ComfyUI for the narrate step (16a; lasttake's adapters/gpu.ts, same owner): Snipster's own on port
// 8388 (lasttake owns 8288), without --lowvram, started for the step and stopped after it, so
// WhisperX gets the 6 GB card back. Breeze TTS 2 runs inside it (worker/breeze.py).
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ProcessError } from '../errors.ts';
import type { Runner, RunResult } from '../proc.ts';

const PORT = '8388';
const COMFY_URL = `http://127.0.0.1:${PORT}`;
const START_TIMEOUT_MS = 3 * 60_000;
const STOP_TIMEOUT_MS = 30_000;
// ComfyUI runs as long as the step does; the step's own timeouts end it sooner.
const RUN_TIMEOUT_MS = 12 * 60 * 60_000;

// ComfyUI portable, where lasttake's setup installed it; SNIPSTER_COMFYUI_DIR for another one.
export const comfyDir = () =>
  process.env.SNIPSTER_COMFYUI_DIR ?? join(homedir(), 'ComfyUI_windows_portable');

// Starts ComfyUI and gives the function that stops it again.
export type Comfy = {
  readonly url: string;
  readonly start: (run: Runner) => Promise<() => Promise<void>>;
};

// What the startup check and Settings look for: ComfyUI, the Breeze node pack and its weights.
export function breezeInstalled(): boolean {
  const dir = comfyDir();
  return [
    join(dir, 'python_embeded', 'python.exe'),
    join(dir, 'ComfyUI', 'custom_nodes', 'ComfyUI-Breeze-TTS-2'),
    join(dir, 'ComfyUI', 'models', 'breezetts2'),
  ].every((path) => existsSync(path));
}

async function isUp(): Promise<boolean> {
  try {
    return (await fetch(`${COMFY_URL}/system_stats`, { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    // Refused, or no answer in 5 s from a ComfyUI still starting or hung: not ready.
    return false;
  }
}

async function waitUntil(ready: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await ready()) {
      return true;
    }
    await sleep(1000);
  }
  return false;
}

// The run settles once ComfyUI exits: a crash before it answered, or our stop.
async function settled(exited: Promise<RunResult>): Promise<RunResult | Error> {
  try {
    return await exited;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

function exitReason(exit: RunResult | Error | null): string {
  if (exit === null) {
    return 'it did not answer within 3 minutes';
  }
  return exit instanceof Error
    ? exit.message
    : `it exited with code ${exit.code}: ${exit.stderr.slice(-500)}`;
}

async function startComfy(run: Runner, dir: string): Promise<() => Promise<void>> {
  // A ComfyUI left running by a crash, or started by hand, is used as it is; the worker frees its
  // models after each round.
  // ponytail: a leftover keeps its CUDA context (~0.5 GB) until the PC restarts; track its pid
  // (lasttake's pid file) if that ever starves WhisperX.
  if (await isUp()) {
    return async () => undefined;
  }
  const stop = new AbortController();
  const python = join(dir, 'python_embeded', 'python.exe');
  const args = ['-s', join('ComfyUI', 'main.py'), '--port', PORT];
  const ended = settled(
    run(python, args, { cwd: dir, signal: stop.signal, timeoutMs: RUN_TIMEOUT_MS }),
  );
  const state: { exit: RunResult | Error | null } = { exit: null };
  const answers = async () => {
    state.exit = await Promise.race([ended, sleep(0, null)]);
    return state.exit === null && (await isUp());
  };
  if (!(await waitUntil(answers, START_TIMEOUT_MS))) {
    stop.abort();
    throw new ProcessError(`ComfyUI in ${dir} did not start: ${exitReason(state.exit)}`);
  }
  return async () => {
    stop.abort();
    await ended;
    // taskkill returns before the process is gone; the card is free once ComfyUI stops answering.
    if (!(await waitUntil(async () => !(await isUp()), STOP_TIMEOUT_MS))) {
      throw new ProcessError(`ComfyUI at ${COMFY_URL} still answers after it was stopped`);
    }
  };
}

export const localComfy = (): Comfy => ({
  url: COMFY_URL,
  start: (run) => startComfy(run, comfyDir()),
});
