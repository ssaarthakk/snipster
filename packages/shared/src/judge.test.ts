import { describe, expect, it } from 'vitest';
import { autoPosts, gateOf, type Judgement } from './judge.ts';

const judge = (verdict: Judgement['verdict'], failures: Judgement['failures'] = []): Judgement => ({
  verdict,
  failures,
  summary: 's',
});

describe('gateOf', () => {
  it('clears a post, holds a failure, and reads a hold without failures as over the cap', () => {
    expect(gateOf(judge('post'))).toBe('cleared');
    expect(gateOf(judge('hold', [{ kind: 'framing', detail: 'cut off' }]))).toBe('held');
    expect(gateOf(judge('hold'))).toBe('extra');
    expect(gateOf(null)).toBeNull();
  });

  it('posts cleared and extra Shorts on their own, never held or unjudged ones', () => {
    expect([autoPosts('cleared'), autoPosts('extra'), autoPosts('held'), autoPosts(null)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
