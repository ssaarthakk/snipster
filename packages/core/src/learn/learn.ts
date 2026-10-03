// S13 learn (product-plan §6): one Claude call compares a channel's winners with its losers and
// rewrites the niche's style profile. The measured pacing stays; the examples become the channel's
// own winners.
import { type Label, type PostStats, type StyleProfile, styleAnswerSchema } from '@snipster/shared';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import type { Runner } from '../proc.ts';
import { LLM_SETTINGS } from '../steps/discover.ts';

export type LearnShort = {
  readonly label: Label;
  readonly url: string;
  readonly title: string;
  readonly creator: string;
  readonly hookText: string | null;
  readonly transcript: string;
  readonly lengthS: number;
  // The design step's reason for choosing the moment.
  readonly why: string;
  readonly stats: PostStats;
};

const compact = (n: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

const bullets = (lines: readonly string[]) => lines.map((line) => `  - ${line}`).join('\n');
const patterns = (list: StyleProfile['hookPatterns']) =>
  bullets(list.map((p) => `${p.pattern} (e.g. "${p.example}")`));

function describeShort(short: LearnShort, i: number): string {
  const facts = [
    short.label.toUpperCase(),
    short.creator,
    `${Math.round(short.stats.avgViewPct)}% average view`,
    `${compact(short.stats.engagedViews)} engaged views`,
    `${compact(short.stats.views)} views`,
    `${Math.round(short.lengthS)} s`,
  ];
  return [
    `[${i + 1}] ${facts.join(' · ')}`,
    `Title: ${short.title}`,
    `Hook text: ${short.hookText ?? '(none)'}`,
    `Why it was chosen: ${short.why}`,
    `Transcript: ${short.transcript || '(no speech)'}`,
  ].join('\n');
}

export async function learnStyle(
  current: StyleProfile,
  shorts: readonly LearnShort[],
  run: Runner,
  logPath?: string,
): Promise<StyleProfile> {
  // Winners first, so an example is a winner when its number is at most their count.
  const ordered = [...shorts].sort(
    (a, b) => Number(a.label === 'loser') - Number(b.label === 'loser'),
  );
  const winners = ordered.filter((s) => s.label === 'winner').length;
  const schema = styleAnswerSchema(ordered.length).refine(
    (answer) => answer.examples.every((e) => e.reference <= winners),
    `examples must be winners (1–${winners})`,
  );
  const answer = await runLlm(
    {
      schema,
      systemPrompt: promptText('learn-system'),
      prompt: renderPrompt('learn', {
        niche: current.niche,
        momentTypes: bullets(current.momentTypes),
        hookPatterns: patterns(current.hookPatterns),
        titlePatterns: patterns(current.titlePatterns),
        notes: current.notes,
        winners,
        shorts: ordered.map(describeShort).join('\n\n'),
      }),
      ...LLM_SETTINGS,
      ...(logPath ? { logPath } : {}),
    },
    run,
  );
  return {
    ...current,
    builtAt: new Date().toISOString(),
    ...answer,
    examples: answer.examples.flatMap(({ reference, why }) => {
      const short = ordered[reference - 1];
      return short
        ? [
            {
              url: short.url,
              channel: short.creator,
              title: short.title,
              views: short.stats.views,
              transcript: short.transcript,
              why,
            },
          ]
        : [];
    }),
  };
}
