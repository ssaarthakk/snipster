import type { Step } from '@snipster/core';
import { describe, expect, it } from 'vitest';
import { logSteps, throttle } from './job-log.ts';

const step = (name: string, run: () => Promise<void>): Step => ({
  name,
  version: 1,
  inputs: [],
  outputs: [],
  run,
});

// A clock the test moves by hand.
function clock() {
  let now = 0;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe('logSteps', () => {
  it('logs when each step starts and how long it took', async () => {
    const time = clock();
    const lines: string[] = [];
    const started: string[] = [];
    const [wrapped] = logSteps(
      [step('transcribe', async () => void time.advance(9 * 60_000 + 30_000))],
      { log: (line) => lines.push(line), onStart: (name) => started.push(name), now: time.now },
    );
    await wrapped?.run('job');
    expect(lines).toEqual(['▶ transcribe started', '✓ transcribe finished in 10 min']);
    expect(started).toEqual(['transcribe']);
  });

  it('logs a failed step and still fails it', async () => {
    const lines: string[] = [];
    const [wrapped] = logSteps(
      [
        step('fetch', async () => {
          throw new Error('HTTP 403');
        }),
      ],
      { log: (line) => lines.push(line), onStart: () => undefined, now: () => 0 },
    );
    await expect(wrapped?.run('job')).rejects.toThrow('HTTP 403');
    expect(lines.at(-1)).toBe('✕ fetch failed after under a minute: HTTP 403');
  });
});

describe('throttle', () => {
  it('passes at most one call per interval', () => {
    const time = clock();
    const got: number[] = [];
    const send = throttle((n: number) => got.push(n), 1000, time.now);
    send(1);
    send(2);
    time.advance(999);
    send(3);
    time.advance(1);
    send(4);
    expect(got).toEqual([1, 4]);
  });
});
