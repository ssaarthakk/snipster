// The judge lists failures; code decides (product-plan §6 S11): a Short with none is posted, one
// with any waits on hold with the reasons, so a person decides.
import type { Judgement } from '@snipster/shared';

export const judgementOf = (answer: Omit<Judgement, 'verdict'>): Judgement => ({
  ...answer,
  verdict: answer.failures.length ? 'hold' : 'post',
});

// Keeps the first `max` posts of a video in ranking order (best first); the others wait on hold.
export function capPosts(
  judgements: readonly (Judgement | null)[],
  max: number,
): (Judgement | null)[] {
  let posts = 0;
  return judgements.map((j) => {
    if (j?.verdict !== 'post') {
      return j;
    }
    posts += 1;
    return posts > max ? { ...j, verdict: 'hold' } : j;
  });
}
