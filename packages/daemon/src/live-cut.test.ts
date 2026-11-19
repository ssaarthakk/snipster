import { describe, expect, it } from 'vitest';
import { type Pending, triage } from './live-cut.ts';

const MINUTE = 60_000;
const NOW = 100 * MINUTE;
// A spike `minutesAgo` minutes before NOW.
const spike = (id: number, minutesAgo: number, ratio: number): Pending => ({
  id,
  at: NOW - minutesAgo * MINUTE,
  ratio,
});

describe('triage', () => {
  it('does pick the strongest spike that has played out, not the oldest', () => {
    const pending = [spike(1, 10, 3.1), spike(2, 6, 9.3), spike(3, 3, 4)];
    expect(triage(pending, NOW)).toEqual({ gone: [], best: spike(2, 6, 9.3) });
  });

  it('does wait for a spike to play out before it can be cut', () => {
    // A cut runs to 45 s after the spike, and the recording needs 20 s more to flush.
    expect(triage([spike(1, 1, 9)], NOW).best).toBeNull();
    expect(triage([spike(1, 1.1, 9)], NOW).best).toEqual(spike(1, 1.1, 9));
  });

  it('does give up a spike whose opening has left the 20 minute recording', () => {
    const pending = [spike(1, 19, 9), spike(2, 5, 2)];
    expect(triage(pending, NOW)).toEqual({ gone: [spike(1, 19, 9)], best: spike(2, 5, 2) });
    expect(triage([spike(1, 18, 9)], NOW).gone).toEqual([]);
  });

  it('does pick nothing when no spike waits', () => {
    expect(triage([], NOW)).toEqual({ gone: [], best: null });
  });
});
