import type { Failure } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { capPosts, judgementOf } from './verdict.ts';

const answer = (...kinds: Failure[]) => ({
  failures: kinds.map((kind) => ({ kind, detail: `${kind} problem` })),
  summary: 's',
});

describe('judgementOf', () => {
  it('posts a Short without failures', () => {
    expect(judgementOf(answer()).verdict).toBe('post');
  });

  it('holds a Short with any failure, keeping the reasons', () => {
    expect(judgementOf(answer('ending'))).toMatchObject({
      verdict: 'hold',
      failures: [{ kind: 'ending', detail: 'ending problem' }],
    });
  });
});

describe('capPosts', () => {
  it('posts the 4 best-ranked clean Shorts of a video and holds the rest', () => {
    const judged = [answer(), answer('title'), answer(), answer(), answer(), answer()].map(
      judgementOf,
    );
    expect(capPosts([...judged, null], 4).map((j) => j?.verdict ?? null)).toEqual([
      'post',
      'hold',
      'post',
      'post',
      'post',
      'hold',
      null,
    ]);
  });
});
