// Shared by `pnpm snip run` and `pnpm eval`: runs a job's steps in this process (no daemon, no DB)
// and prints progress.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { runProcess, runSteps, type Step } from '@snipster/core';
import type { Status, StepState } from '@snipster/shared';
import { jobDirOf, workerDir, ytDlp } from './paths.ts';

export const print = (line: string) => process.stdout.write(`${line}\n`);

export const stepContext = {
  run: runProcess,
  workerDir,
  ytDlp,
  log: (message: string) => print(`   ${message}`),
};

function reporter() {
  const started = new Map<string, number>();
  return (step: string, state: StepState) => {
    const seconds = ((Date.now() - (started.get(step) ?? Date.now())) / 1000).toFixed(1);
    if (state.status === 'running') {
      started.set(step, Date.now());
      print(`> ${step}`);
    } else if (state.status === 'done') {
      print(started.has(step) ? `ok ${step} (${seconds} s)` : `ok ${step} (cached)`);
    } else {
      print(`${state.status.toUpperCase()} ${step}: ${state.error ?? ''}`);
    }
  };
}

// `force` reruns one step (and, through the changed outputs, every step after it).
export async function runJob(
  source: string,
  steps: readonly Step[],
  force?: string,
): Promise<{ jobDir: string; status: Status }> {
  const jobDir = jobDirOf(source);
  await mkdir(jobDir, { recursive: true });
  if (force) {
    await rm(join(jobDir, 'manifests', `${force}.json`), { force: true });
  }
  print(`job folder: ${jobDir}`);
  return { jobDir, status: await runSteps(jobDir, steps, reporter()) };
}
