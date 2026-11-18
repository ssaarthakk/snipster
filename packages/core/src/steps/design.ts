// S8 design: one Claude call per top-ranked moment graded strong turns it into an EDL intent — a
// hook-first edit keyed by word indices, as long as its kind of moment aims for (product-plan §6 S8,
// docs/research/2026-09-28-viral-clips.md, docs/plans/2026-11-17-quality-bar.md).
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  DEFAULT_SETTINGS,
  designSchema,
  GradesSchema,
  KIND_LENGTH_S,
  type MergedCandidate,
  MergedSchema,
  MetadataSchema,
  type MomentKind,
  RankingSchema,
  type ShortPlan,
  type Shorts,
  ShortsSchema,
  type StepModel,
  type StyleProfile,
  TranscriptSchema,
} from '@snipster/shared';
import { bestHook } from '../edl/hook-score.ts';
import { SchemaError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import type { Range } from '../media/sections.ts';
import { styleBlock } from '../style/prompt.ts';
import type { WorkerContext } from '../worker.ts';
import {
  candidatesFile,
  freshLog,
  LLM_SETTINGS,
  namedTagger,
  promptParams,
  TAG_INPUT_FILES,
} from './discover.ts';
import { planBlock, rollPlan } from './short-plan.ts';

const CONTEXT_SENTENCES = 30;

export const intentFile = (nn: string) => `shorts/${nn}.intent.json`;

// The words Claude edits a moment from: its sentences ±30, each word with its global index.
// The review step shows the same window, so a fix is checked against the same bounds.
export async function momentWords(jobDir: string) {
  const { inputs, names, text } = await namedTagger(jobDir);
  const { sentences, words } = inputs.transcript;
  const around = (c: MergedCandidate) => {
    const from = Math.min(...c.ranges.map((r) => r.from));
    const to = Math.max(...c.ranges.map((r) => r.to));
    const window = {
      from: Math.max(0, from - CONTEXT_SENTENCES),
      to: Math.min(sentences.length - 1, to + CONTEXT_SENTENCES),
    };
    const first = sentences[window.from]?.firstWord ?? 0;
    const last = sentences[window.to]?.lastWord ?? 0;
    return { from, to, first, last, text: text.wordRange(window) };
  };
  return { words, names, around };
}

// The stretch of source time each designed Short may use: its window above. Phase 9 downloads only
// these stretches of video (fetch-video); a review fix stays inside them.
export async function designWindows(jobDir: string): Promise<Range[]> {
  const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { words, around } = await momentWords(jobDir);
  return shorts
    .filter((s) => s.error === null)
    .flatMap((s) => {
      const candidate = candidates.find((c) => c.id === s.candidateId);
      if (!candidate) {
        return [];
      }
      const { first, last } = around(candidate);
      return [{ start: words[first]?.start ?? 0, end: words[last]?.end ?? 0 }];
    });
}

const openersBlock = (openers: readonly string[]) => {
  const list = openers.map((o) => `- ${o}`).join('\n');
  return list
    ? `\nNarration openers the channel posted lately (start yours differently):\n${list}\n`
    : '';
};

async function designer(jobDir: string, style: StyleProfile | null, openers: readonly string[]) {
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { words, names, around } = await momentWords(jobDir);
  const prompt = (c: MergedCandidate, kind: MomentKind, plan: ShortPlan) => {
    const { from, to, first, last, text } = around(c);
    const [shortest, longest] = KIND_LENGTH_S[kind];
    const rendered = renderPrompt('design', {
      title: metadata.title,
      channel: metadata.channel ?? 'unknown',
      speakers: [...names].map(([id, name]) => `${id} = ${name}`).join(', ') || 'not named',
      style: style ? `\n${styleBlock(style)}\n` : '',
      openers: openersBlock(openers),
      hook: c.hook,
      payoff: c.payoff,
      reasons: c.reasons.join(' / '),
      kind,
      length: `${shortest}–${longest} s`,
      from,
      to,
      firstWord: first,
      lastWord: last,
      words: text,
      plan: planBlock(plan),
    });
    return { prompt: rendered, first, last };
  };
  return { prompt, words };
}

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

// The best-ranked moments graded strong, at most `top`; a moment the grades left out counts as weak.
async function topCandidates(jobDir: string, top: number) {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { order } = await readJson(join(jobDir, 'ranking.json'), RankingSchema);
  const { grades } = await readJson(join(jobDir, 'grades.json'), GradesSchema);
  // Speech length stands in for video length (transcript.json is already an input of this step).
  const { words } = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const strong = new Map(grades.filter((g) => g.grade === 'strong').map((g) => [g.id, g.kind]));
  const chosen = pickDistinct(
    order.flatMap((entry) => (strong.has(entry.id) ? (byId.get(entry.id) ?? []) : [])),
    top,
    words.at(-1)?.end ?? 0,
  );
  return chosen.map((candidate) => ({ candidate, kind: strong.get(candidate.id) ?? 'talk' }));
}

// One Short's edit, saved as its intent; or why it has none. An edit Claude could not get right
// costs only this Short. Anything else (a usage limit, Claude unreachable or timing out) fails the
// step, so a rerun designs these Shorts again.
async function designOne(
  ctx: WorkerContext,
  jobDir: string,
  nn: string,
  call: { schema: ReturnType<typeof designSchema>; prompt: string; llm: StepModel },
): Promise<{ error: string | null; title?: string }> {
  try {
    const answer = await runLlm(
      {
        schema: call.schema,
        systemPrompt: promptText('design-system'),
        prompt: call.prompt,
        logPath: await freshLog(jobDir, `design-${nn}`),
        ...call.llm,
      },
      ctx.run,
    );
    const intent = { ...answer, hookText: bestHook(answer.hookOptions) };
    await writeJson(join(jobDir, intentFile(nn)), intent);
    // A declined moment is kept with its reason (visible in the files), but not rendered.
    return {
      error: intent.skip === null ? null : `skipped: ${intent.skip}`,
      title: intent.meta.title,
    };
  } catch (error) {
    if (!(error instanceof SchemaError)) {
      throw error;
    }
    ctx.log(`design ${nn} failed: ${String(error)}`);
    return { error: String(error) };
  }
}

// `style`: the niche's style profile; without one, the design prompt is niche-neutral.
// `llm` and `top` come from the app's settings: the model, and at most how many Shorts per video.
type DesignOptions = {
  readonly style?: StyleProfile | null;
  readonly llm?: StepModel;
  readonly top?: number;
  // The first narration lines of the channel's latest posts (16h), so a new Short opens
  // differently. Not a step param: a resumed job shouldn't redesign because others posted since.
  readonly openers?: readonly string[];
  // Each Short's format and narrator (short-plan.ts); tests fix it.
  readonly roll?: (jobId: string, nn: string) => ShortPlan;
};

export function designStep(
  ctx: WorkerContext,
  {
    style = null,
    llm = LLM_SETTINGS,
    top = DEFAULT_SETTINGS.shortsPerVideo,
    openers = [],
    roll = rollPlan,
  }: DesignOptions = {},
): Step {
  const templates = ['design-system', 'design', ...(style ? ['design-style'] : [])];
  return {
    name: 'design',
    // 2: only moments graded strong, with a length per kind. 3: the hook scorer (16c). 4: rolled
    // format and narrator.
    version: 4,
    params: { ...promptParams(templates, llm), top, ...(style ? { style } : {}) },
    inputs: [
      'metadata.json',
      'merged.json',
      'ranking.json',
      'grades.json',
      candidatesFile('story'),
      ...TAG_INPUT_FILES,
    ],
    outputs: ['shorts/index.json'],
    run: async (jobDir) => {
      const { prompt, words } = await designer(jobDir, style, openers);
      await mkdir(join(jobDir, 'shorts'), { recursive: true });
      const shorts: Shorts['shorts'] = [];
      for (const [i, { candidate, kind }] of (await topCandidates(jobDir, top)).entries()) {
        const nn = String(i + 1).padStart(2, '0');
        const plan = roll(basename(jobDir), nn);
        const request = prompt(candidate, kind, plan);
        const done = await designOne(ctx, jobDir, nn, {
          schema: designSchema(words, { from: request.first, to: request.last }, plan),
          prompt: request.prompt,
          llm,
        });
        shorts.push({ nn, candidateId: candidate.id, ...done });
      }
      await writeJson(join(jobDir, 'shorts', 'index.json'), { shorts });
    },
  };
}
