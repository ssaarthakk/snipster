// Which ranked moments become Shorts (S8): the ones graded strong, far enough apart. Pure.
import type { Grades, MergedCandidate, MomentKind } from '@snipster/shared';

// Moments this close usually share a topic, and two Shorts on one topic compete with each other.
// Short videos get a smaller gap (a tenth of their length), or they would yield only 1–2 Shorts.
const MAX_APART_S = 180;

const apart = (a: MergedCandidate, b: MergedCandidate, gap: number) =>
  a.spans.every((x) => b.spans.every((y) => x.start - y.end >= gap || y.start - x.end >= gap));

// The best-ranked moments, skipping any too close to one already chosen.
export function pickDistinct(
  ranked: readonly MergedCandidate[],
  count: number,
  videoS: number,
): MergedCandidate[] {
  const gap = Math.min(MAX_APART_S, videoS / 10);
  const chosen: MergedCandidate[] = [];
  for (const candidate of ranked) {
    if (chosen.length < count && chosen.every((c) => apart(c, candidate, gap))) {
      chosen.push(candidate);
    }
  }
  return chosen;
}

export type Graded = {
  readonly candidate: MergedCandidate;
  readonly kind: MomentKind;
  // Why its Short is held for you: the checks it failed at merge, and a grade below strong.
  readonly flags: string[];
};

// The ranked moments graded strong; a moment the grades left out counts as weak. A live cut always
// gives one: with none strong, its best-ranked `maybe`, else its best-ranked moment, flagged.
export function pickGraded(
  ranked: readonly MergedCandidate[],
  grades: Grades['grades'],
  live: boolean,
): Graded[] {
  const gradeOf = new Map(grades.map((g) => [g.id, g]));
  const graded = (candidate: MergedCandidate, flags: readonly string[] = []): Graded => ({
    candidate,
    kind: gradeOf.get(candidate.id)?.kind ?? 'talk',
    flags: [...(candidate.flags ?? []), ...flags],
  });
  const strong = ranked.filter((c) => gradeOf.get(c.id)?.grade === 'strong');
  const floor = ranked.find((c) => gradeOf.get(c.id)?.grade === 'maybe') ?? ranked[0];
  if (strong.length || !live || !floor) {
    return strong.map((c) => graded(c));
  }
  const grade = gradeOf.get(floor.id);
  return [graded(floor, [grade ? `Graded ${grade.grade}: ${grade.reason}` : 'It was not graded.'])];
}
