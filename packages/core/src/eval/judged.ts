// Your ratings as the eval signal (product-plan §13). Ratings are kept by source time span: a
// candidate that covers the same moment as a rated one inherits its rating, so after a prompt
// change only genuinely new moments need rating.
import { type Judgments, LENSES, type Lens, type Rating, type Span } from '@snipster/shared';
import { duration, overlap } from '../moments/merge.ts';

const SAME_MOMENT = 0.75;
const VALUE: Record<Rating, number> = { good: 1, ok: 0.5, bad: 0 };

type Entry = Judgments['ratings'][number];

const sameMoment = (a: readonly Span[], b: readonly Span[]) =>
  overlap(a, b) >= SAME_MOMENT * Math.max(duration(a), duration(b));

export const ratingFor = (spans: readonly Span[], judgments: Judgments): Entry | undefined =>
  judgments.ratings.findLast((entry) => sameMoment(entry.spans, spans));

// Replaces the rating of the same moment, or adds one.
export function rate(judgments: Judgments, entry: Entry): Judgments {
  const others = judgments.ratings.filter((e) => !sameMoment(e.spans, entry.spans));
  return { ratings: [...others, entry] };
}

type RankedCandidate = { readonly spans: readonly Span[]; readonly lenses: readonly Lens[] };

// Sums and counts, so videos add up; the report turns them into rates.
export type JudgedScore = {
  readonly candidates: number;
  readonly rated: number;
  readonly top3: readonly [value: number, rated: number];
  readonly top5: readonly [value: number, rated: number];
  readonly top8: readonly [value: number, rated: number];
  // Pairs rated differently: how many the ranking orders the way you do.
  readonly agreement: readonly [agreeing: number, compared: number];
  // Per discovery lens, in LENSES order.
  readonly byLens: readonly (readonly [value: number, rated: number])[];
};

const valueAndCount = (values: readonly (number | undefined)[]) => {
  const rated = values.filter((v): v is number => v !== undefined);
  return [rated.reduce((sum, v) => sum + v, 0), rated.length] as const;
};

function agreement(values: readonly (number | undefined)[]): readonly [number, number] {
  let agreeing = 0;
  let compared = 0;
  values.forEach((higher, i) => {
    for (const lower of values.slice(i + 1)) {
      if (higher !== undefined && lower !== undefined && higher !== lower) {
        compared++;
        agreeing += higher > lower ? 1 : 0;
      }
    }
  });
  return [agreeing, compared];
}

// `ranked` is in ranking order, best first.
export function scoreJudged(ranked: readonly RankedCandidate[], judgments: Judgments): JudgedScore {
  const values = ranked.map((c) => {
    const entry = ratingFor(c.spans, judgments);
    return entry ? VALUE[entry.rating] : undefined;
  });
  return {
    candidates: ranked.length,
    rated: valueAndCount(values)[1],
    top3: valueAndCount(values.slice(0, 3)),
    top5: valueAndCount(values.slice(0, 5)),
    top8: valueAndCount(values.slice(0, 8)),
    agreement: agreement(values),
    byLens: LENSES.map((lens) =>
      valueAndCount(values.filter((_, i) => ranked[i]?.lenses.includes(lens))),
    ),
  };
}
