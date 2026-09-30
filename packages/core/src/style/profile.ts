// One Claude call reads a niche's reference Shorts (transcripts, titles, views, measurements) and
// describes what makes them work; code adds the measured spread (product-plan §8, ADR-0007).
import {
  type Measures,
  type Reference,
  type StyleProfile,
  styleAnswerSchema,
} from '@snipster/shared';
import { StyleError } from '../errors.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import type { Runner } from '../proc.ts';
import { LLM_SETTINGS } from '../steps/discover.ts';
import { spreadOf } from './measure.ts';

// Fewer than this and the profile would describe a few Shorts, not the niche.
const MIN_REFERENCES = 10;

export type AnalyzedReference = {
  readonly reference: Reference;
  readonly transcript: string;
  readonly measures: Measures;
};

const compact = (n: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function describeReference({ reference, transcript, measures }: AnalyzedReference, i: number) {
  const facts = [
    reference.channel,
    `${compact(reference.views)} views`,
    `${Math.round(measures.lengthS)} s`,
    `${measures.cutsPer10s} cuts per 10 s`,
    `${measures.wordsPerSecond} words/s`,
    `speech starts at ${measures.firstWordS} s`,
  ];
  return `[${i + 1}] ${facts.join(' · ')}\nTitle: ${reference.title}\nTranscript: ${transcript || '(no speech)'}`;
}

export async function buildProfile(
  niche: string,
  analyzed: readonly AnalyzedReference[],
  run: Runner,
  logPath?: string,
): Promise<StyleProfile> {
  if (analyzed.length < MIN_REFERENCES) {
    throw new StyleError(
      `Only ${analyzed.length} reference Shorts could be analyzed; a profile needs at least ${MIN_REFERENCES}`,
    );
  }
  const answer = await runLlm(
    {
      schema: styleAnswerSchema(analyzed.length),
      systemPrompt: promptText('style-system'),
      prompt: renderPrompt('style', {
        niche,
        count: analyzed.length,
        references: analyzed.map(describeReference).join('\n\n'),
      }),
      ...LLM_SETTINGS,
      ...(logPath ? { logPath } : {}),
    },
    run,
  );
  return {
    niche,
    builtAt: new Date().toISOString(),
    references: analyzed.map((a) => a.reference),
    stats: spreadOf(analyzed.map((a) => a.measures)),
    ...answer,
    examples: answer.examples.flatMap(({ reference, why }) => {
      const picked = analyzed[reference - 1];
      return picked ? [{ ...picked.reference, transcript: picked.transcript, why }] : [];
    }),
  };
}
