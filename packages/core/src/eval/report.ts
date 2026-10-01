// The `pnpm eval` report as Markdown: your ratings first, official Shorts when listed
// (product-plan §13).
import { LENSES } from '@snipster/shared';
import type { Calibration } from './calibration.ts';
import type { EpisodeEval } from './evaluate.ts';
import type { JudgedScore } from './judged.ts';
import type { EpisodeScore } from './score.ts';

export type EpisodeResult = {
  readonly id: string;
  readonly kind: string;
  readonly outcome: EpisodeEval | { readonly error: string };
};

type Pair = readonly [number, number];

const pct = (count: number, total: number) =>
  total ? `${Math.round((100 * count) / total)}%` : '–';
const rate = ([part, of]: Pair) => (of ? `${pct(part, of)} (${of})` : '–');
const row = (values: readonly string[]) => `| ${values.join(' | ')} |`;
const table = (header: readonly string[], rows: readonly (readonly string[])[]) => [
  row(header),
  row(header.map(() => '---')),
  ...rows.map(row),
];

const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];

function totalJudged(scores: readonly JudgedScore[]): JudgedScore {
  const zero: Pair = [0, 0];
  return scores.reduce<JudgedScore>(
    (sum, s) => ({
      candidates: sum.candidates + s.candidates,
      rated: sum.rated + s.rated,
      top3: add(sum.top3, s.top3),
      top5: add(sum.top5, s.top5),
      top8: add(sum.top8, s.top8),
      agreement: add(sum.agreement, s.agreement),
      byLens: LENSES.map((_, i) => add(sum.byLens[i] ?? zero, s.byLens[i] ?? zero)),
    }),
    { candidates: 0, rated: 0, top3: zero, top5: zero, top8: zero, agreement: zero, byLens: [] },
  );
}

const judgedCells = (s: JudgedScore) => [
  `${s.rated}/${s.candidates}`,
  rate(s.top5),
  rate(s.top8),
  rate(s.agreement),
  ...s.byLens.map(rate),
];

// Finished Shorts (at most 6 per video, so 'All' is the top 8 figure).
function shortsSection(
  scored: readonly { id: string; kind: string; eval: EpisodeEval }[],
): string[] {
  const withShorts = scored.flatMap((r) => (r.eval.shorts ? [{ ...r, score: r.eval.shorts }] : []));
  if (!withShorts.length) {
    return [];
  }
  const cells = (s: JudgedScore) => [
    `${s.rated}/${s.candidates}`,
    rate(s.top8),
    rate(s.top3),
    rate(s.agreement),
  ];
  const rows = withShorts.map((r) => [r.id, r.kind, ...cells(r.score)]);
  const total = ['**Total**', '', ...cells(totalJudged(withShorts.map((r) => r.score)))];
  return [
    '## Finished Shorts',
    '',
    ...table(['Video', 'Kind', 'Rated', 'All', 'Top 3', 'Agreement'], [...rows, total]),
    '',
  ];
}

// The safety gate vs your ratings (product-plan §6 S11).
function judgeSection(scored: readonly { id: string; eval: EpisodeEval }[]): string[] {
  const withJudge = scored.flatMap((r) => (r.eval.judge ? [{ id: r.id, c: r.eval.judge }] : []));
  if (!withJudge.length) {
    return [];
  }
  const sum = (pick: (c: Calibration) => number) => withJudge.reduce((n, r) => n + pick(r.c), 0);
  const cells = (c: Omit<Calibration, 'disagreements'>) => [
    String(c.compared),
    rate([c.agreeing, c.compared]),
    String(c.badPassed),
    String(c.likedFlagged),
  ];
  const rows = withJudge.map(({ id, c }) => [id, ...cells(c)]);
  const total = [
    '**Total**',
    ...cells({
      compared: sum((c) => c.compared),
      agreeing: sum((c) => c.agreeing),
      badPassed: sum((c) => c.badPassed),
      likedFlagged: sum((c) => c.likedFlagged),
    }),
  ];
  const disagreements = withJudge.flatMap(({ id, c }) =>
    c.disagreements.map((d) => `- ${id} ${d}`),
  );
  return [
    '## Safety gate vs your ratings',
    '',
    'The gate should flag a failure in what you rated Bad and in nothing else. Holds from the 4-posts-per-video cap are not counted.',
    '',
    ...table(['Video', 'Compared', 'Agree', 'Bad passed', 'Liked flagged'], [...rows, total]),
    ...(disagreements.length ? ['', ...disagreements] : []),
    '',
  ];
}

function totalOfficial(scores: readonly EpisodeScore[]): EpisodeScore {
  const sum = (pick: (s: EpisodeScore) => number) => scores.reduce((n, s) => n + pick(s), 0);
  return {
    officials: sum((s) => s.officials),
    found: sum((s) => s.found),
    top5: sum((s) => s.top5),
    top8: sum((s) => s.top8),
    reciprocalRanks: sum((s) => s.reciprocalRanks),
    byPass: LENSES.map((_, i) => sum((s) => s.byPass[i] ?? 0)),
  };
}

const officialCells = (s: EpisodeScore) => [
  String(s.officials),
  rate([s.found, s.officials]),
  rate([s.top5, s.officials]),
  rate([s.top8, s.officials]),
  s.officials ? (s.reciprocalRanks / s.officials).toFixed(2) : '–',
  ...s.byPass.map((found) => pct(found, s.officials)),
];

function officialSection(scored: readonly { id: string; eval: EpisodeEval }[]): string[] {
  const withShorts = scored.flatMap((r) =>
    r.eval.official ? [{ ...r, score: r.eval.official }] : [],
  );
  if (!withShorts.length) {
    return [];
  }
  const header = ['Video', 'Shorts', 'Found', 'Top 5', 'Top 8', 'MRR', ...LENSES];
  const rows = withShorts.map((r) => [r.id, ...officialCells(r.score)]);
  const total = ['**Total**', ...officialCells(totalOfficial(withShorts.map((r) => r.score)))];
  const unmatched = scored.flatMap((r) => r.eval.unmatched.map((url) => `- ${r.id}: ${url}`));
  return [
    '',
    '## Official Shorts',
    '',
    table(header, [...rows, total]).join('\n'),
    ...(unmatched.length ? ['', 'Not found in their video:', ...unmatched] : []),
  ];
}

export function formatReport(results: readonly EpisodeResult[], date: string): string {
  const scored = results.flatMap((r) => ('judged' in r.outcome ? [{ ...r, eval: r.outcome }] : []));
  const failed = results.flatMap((r) =>
    'error' in r.outcome ? [`- ${r.id}: ${r.outcome.error}`] : [],
  );
  const header = ['Video', 'Kind', 'Rated', 'Top 5', 'Top 8', 'Agreement', ...LENSES];
  const rows = scored.map((r) => [r.id, r.kind, ...judgedCells(r.eval.judged)]);
  const total = ['**Total**', '', ...judgedCells(totalJudged(scored.map((r) => r.eval.judged)))];
  return [
    `# Eval ${date}`,
    '',
    'Your ratings: Good = 1, OK = ½, Bad = 0. Top N = average rating of the rated items the ranking put there (count in brackets). Agreement = rated pairs the ranking orders the way you do. Lens columns = average rating of moments that lens found.',
    '',
    ...shortsSection(scored),
    ...judgeSection(scored),
    '## Raw moments',
    '',
    ...table(header, [...rows, total]),
    ...officialSection(scored),
    ...(failed.length ? ['', '## Failed videos', ...failed] : []),
    '',
  ].join('\n');
}
