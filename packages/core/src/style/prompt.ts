// A niche style profile as prompt text: the design step's style block and the niche discovery lens.
import type { StyleProfile } from '@snipster/shared';
import { renderPrompt } from '../llm/prompts.ts';

const bullets = (lines: readonly string[]) => lines.map((line) => `  - ${line}`).join('\n');

const patterns = (list: StyleProfile['hookPatterns']) =>
  bullets(list.map((p) => `${p.pattern} (e.g. "${p.example}")`));

export const nicheLens = (profile: StyleProfile) =>
  renderPrompt('lens-niche', {
    momentTypes: bullets(profile.momentTypes),
    hookPatterns: patterns(profile.hookPatterns),
  });

// The design rules' length range (15–35 s, a story up to 45 s): the niche's lengths are shown within
// it, so the style block never contradicts the rules. Code enforces 12–60 s either way.
const MIN_LENGTH_S = 15;
const MAX_LENGTH_S = 45;
const withinRules = (s: number) => Math.min(MAX_LENGTH_S, Math.max(MIN_LENGTH_S, Math.round(s)));

export function styleBlock(profile: StyleProfile): string {
  const { lengthS, firstWordS, wordsPerSecond } = profile.stats;
  const examples = profile.examples.map(
    (e, i) =>
      `Example ${i + 1}: "${e.title}" (${e.channel}). Why it works: ${e.why}\n${e.transcript}`,
  );
  return renderPrompt('design-style', {
    lengthLow: withinRules(lengthS.p25),
    lengthHigh: withinRules(lengthS.p75),
    lengthMedian: withinRules(lengthS.median),
    firstWordS: firstWordS.median,
    wordsPerSecond: wordsPerSecond.median,
    hookPatterns: patterns(profile.hookPatterns),
    titlePatterns: patterns(profile.titlePatterns),
    notes: profile.notes,
    examples: examples.join('\n\n'),
  });
}
