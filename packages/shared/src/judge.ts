import { z } from 'zod';

// S11 final judge (product-plan §6), a safety gate: it lists concrete editing failures and never
// guesses taste or virality. Measured 2026-10-01: rubric scores told a channel's real hits from its
// flops only 57% of the time (50% = chance), so they decided nothing worth trusting.

export const FAILURES = ['framing', 'ending', 'captions', 'title', 'context'] as const;
export type Failure = (typeof FAILURES)[number];

export const JudgeAnswerSchema = z.object({
  failures: z.array(z.object({ kind: z.enum(FAILURES), detail: z.string() })),
  summary: z.string(),
});
export type JudgeAnswer = z.infer<typeof JudgeAnswerSchema>;

// post: no failure. hold: a person decides (the failures say why).
const VERDICTS = ['post', 'hold'] as const;
export type Verdict = (typeof VERDICTS)[number];

// What the S10 visual review did to a Short.
export const ReviewNoteSchema = z.object({
  rounds: z.number().int(),
  issues: z.array(z.string()),
});

// Why a Short is held: the judge's failures, or `moment` — a check its moment failed earlier (merge,
// grade, review) that code kept as a flag instead of dropping it. Claude never answers `moment`.
export const HOLD_KINDS = [...FAILURES, 'moment'] as const;
export type HoldKind = (typeof HOLD_KINDS)[number];

export const JudgementSchema = z.object({
  failures: z.array(z.object({ kind: z.enum(HOLD_KINDS), detail: z.string() })),
  summary: z.string(),
  verdict: z.enum(VERDICTS),
});
export type Judgement = z.infer<typeof JudgementSchema>;

// Where the gate leaves a Short: cleared (posts on its own), extra (cleared, but past the video's
// posts cap: it posts on its own after the others; `capPosts` stores it as a hold without
// failures), or held (a failure: you decide). null: not judged.
export const GATES = ['cleared', 'extra', 'held'] as const;
export type Gate = (typeof GATES)[number];

export function gateOf(judge: Judgement | null | undefined): Gate | null {
  if (!judge) {
    return null;
  }
  if (judge.verdict === 'post') {
    return 'cleared';
  }
  return judge.failures.length ? 'held' : 'extra';
}

// Posts without your approval.
export const autoPosts = (gate: Gate | null) => gate === 'cleared' || gate === 'extra';
