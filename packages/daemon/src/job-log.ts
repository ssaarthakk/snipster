// What a running job tells the app's queue: when each step starts and how long it took (the job
// log), and its progress, throttled so a chatty tool doesn't flood the event stream.
import type { Step } from '@snipster/core';
import { formatDuration } from '@snipster/shared';

type StepLog = {
  readonly log: (line: string) => void;
  readonly onStart: (step: string) => void;
  readonly now?: () => number;
};

export function logSteps(
  steps: readonly Step[],
  { log, onStart, now = Date.now }: StepLog,
): Step[] {
  return steps.map((step) => ({
    ...step,
    run: async (jobDir) => {
      onStart(step.name);
      log(`▶ ${step.name} started`);
      const started = now();
      const took = () => formatDuration((now() - started) / 1000);
      try {
        await step.run(jobDir);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(`✕ ${step.name} failed after ${took()}: ${message}`);
        throw error;
      }
      log(`✓ ${step.name} finished in ${took()}`);
    },
  }));
}

// Passes at most one call per `ms`; the calls in between are dropped.
export function throttle<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
  now: () => number = Date.now,
): (...args: A) => void {
  let last = Number.NEGATIVE_INFINITY;
  return (...args) => {
    if (now() - last >= ms) {
      last = now();
      fn(...args);
    }
  };
}
