// The judge lists failures; code decides (product-plan §6 S11): a Short with none is posted, one
// with any waits on hold with the reasons, so a person decides.
import type { JudgeAnswer, Judgement } from '@snipster/shared';

// Posts per video: the rest of the post-worthy Shorts wait on hold.
const MAX_POSTS = 4;

export const judgementOf = (answer: JudgeAnswer): Judgement => ({
  ...answer,
  verdict: answer.failures.length ? 'hold' : 'post',
});

// Keeps the first posts in ranking order (best first); the others become holds.
export function capPosts(judgements: readonly (Judgement | null)[]): (Judgement | null)[] {
  let posts = 0;
  return judgements.map((j) => {
    if (j?.verdict !== 'post') {
      return j;
    }
    posts += 1;
    return posts > MAX_POSTS ? { ...j, verdict: 'hold' } : j;
  });
}
