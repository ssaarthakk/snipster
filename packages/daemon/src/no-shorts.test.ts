import type { Merged, ShortEntry } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { noShortsReason } from './no-shorts.ts';

const checks = { found: 69, context: 3, length: 0, unclear: 66 };
const merged = (found = checks): Merged => ({ candidates: [], checks: found });
const short = (error: string | null) => ({ nn: '01', error }) as ShortEntry;

describe('noShortsReason', () => {
  it('says nothing when a Short is left to review', () => {
    expect(noShortsReason(merged(), [short('dropped in review: dull'), short(null)])).toBeNull();
  });

  it('says why when every check dropped every moment', () => {
    expect(noShortsReason(merged(), [])).toBe(
      'Claude found 69 moments, but none passed the checks: 66 had too many unclear words in the ' +
        'transcript, 3 needed context from earlier in the stream. Unclear words mostly mean noisy ' +
        'audio.',
    );
  });

  it('does give the grades and the best moment’s reason when none was graded strong', () => {
    const kept = { ...merged(), candidates: [{ id: 'c01' }] } as Merged;
    const grade = (id: string, grade: 'maybe' | 'weak', reason: string) => ({
      id,
      grade,
      kind: 'rp' as const,
      reason,
    });
    const grades = [grade('c01', 'weak', 'No payoff.'), grade('c02', 'maybe', 'Cutscene talk.')];
    expect(noShortsReason(kept, [], grades)).toBe(
      'Claude graded no moment strong enough for a Short (1 maybe, 1 weak). The best one: ' +
        'Cutscene talk.',
    );
  });

  it('says when Claude found nothing at all', () => {
    expect(noShortsReason(merged({ ...checks, found: 0 }), [])).toMatch(/found no moment/);
  });

  it('gives the first error when every Short was dropped later', () => {
    expect(noShortsReason(merged(), [short('dropped in review: dull'), short('x')])).toBe(
      'All 2 Shorts were dropped. The first one: dropped in review: dull.',
    );
  });

  it('points to the log for a job merged before the checks were kept', () => {
    expect(noShortsReason(null, [])).toMatch(/log says why/);
  });
});
