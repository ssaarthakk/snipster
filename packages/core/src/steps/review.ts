// S10 visual review (product-plan §6): Claude looks at frames of each finished Short and passes it,
// fixes the edit (a revised intent: word indices), has it reframed (the framing director, from its
// issues) or drops it. A fixed or reframed Short is re-rendered and reviewed again. The same editor
// heals a Short the safety check held, from the check's failures (judge.ts).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  type CamBox,
  type EdlIntent,
  EdlIntentSchema,
  MergedSchema,
  MetadataSchema,
  RenderEdlSchema,
  reviewSchema,
  type ShortEntry,
  ShortsSchema,
  type StepModel,
} from '@snipster/shared';
import { SchemaError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { reviewDir, reviewImages } from '../review/images.ts';
import type { WorkerContext } from '../worker.ts';
import { intentFile, momentWords } from './design.ts';
import {
  candidatesFile,
  freshLog,
  LLM_SETTINGS,
  promptParams,
  TAG_INPUT_FILES,
} from './discover.ts';
import { edlFile, fixFile, SHORTS_LISTS, shortRenderer } from './shorts.ts';

const MAX_ROUNDS = 3;

// The edit a finished Short was rendered from: the review's fix, or the design.
export function intentPath(jobDir: string, nn: string): string {
  const fixed = join(jobDir, fixFile(nn));
  return existsSync(fixed) ? fixed : join(jobDir, intentFile(nn));
}
export const finalIntent = (jobDir: string, nn: string): Promise<EdlIntent> =>
  readJson(intentPath(jobDir, nn), EdlIntentSchema);

// One review question: render the images of the Short's latest render and ask Claude.
async function reviewAsker(ctx: WorkerContext, jobDir: string, llm: StepModel) {
  const { title } = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { words, around } = await momentWords(jobDir);
  return async (
    entry: ShortEntry,
    intent: EdlIntent,
    { round, logPath, feedback }: { round: number; logPath: string; feedback: string | null },
  ) => {
    const candidate = candidates.find((c) => c.id === entry.candidateId);
    if (!candidate) {
      throw new Error(`Short ${entry.nn}: candidate ${entry.candidateId} is not in merged.json`);
    }
    const moment = around(candidate);
    const edl = await readJson(join(jobDir, edlFile(entry.nn)), RenderEdlSchema);
    const images = await reviewImages(ctx, jobDir, entry.nn, edl);
    return runLlm(
      {
        schema: reviewSchema(words, { from: moment.first, to: moment.last }),
        systemPrompt: promptText('review-system'),
        prompt: renderPrompt('review', {
          title,
          nn: entry.nn,
          shortTitle: intent.meta.title,
          durationS: edl.durationS.toFixed(1),
          round: round > 1 ? ' (reviewed again, after your fix)' : '',
          feedback: feedback ? `\nA final check found this wrong:\n${feedback}\n` : '',
          images: images.map((path) => `- ${path}`).join('\n'),
          intent: JSON.stringify(intent, null, 2),
          firstWord: moment.first,
          lastWord: moment.last,
          words: moment.text,
        }),
        imagesDir: join(jobDir, reviewDir(entry.nn)),
        logPath,
        ...llm,
      },
      ctx.run,
    );
  };
}

// What a reframe tells the framing director: the review's issues, else its reason.
const framingFeedback = (issues: readonly { atS: number; problem: string }[], reason: string) =>
  issues.length ? issues.map((i) => `${i.atS} s: ${i.problem}`).join('\n') : reason;

type Answer = Awaited<ReturnType<Awaited<ReturnType<typeof reviewAsker>>>>;
type Render = Awaited<ReturnType<typeof shortRenderer>>;

// Renders the Short again as the answer asks: reframed (same words), or from the fixed intent.
type Redo = { jobDir: string; nn: string; intent: EdlIntent; answer: Answer };

async function rerender(render: Render, { jobDir, nn, intent, answer }: Redo) {
  if (answer.verdict === 'reframe') {
    const feedback = framingFeedback(answer.issues, answer.reason);
    return { intent, rendered: await render(nn, intent, feedback) };
  }
  const fixed = answer.intent ?? intent;
  await writeJson(join(jobDir, fixFile(nn)), fixed);
  return { intent: fixed, rendered: await render(nn, fixed) };
}

// The answer ends the review: a pass, a drop, or no rounds left (a heal keeps the Short).
const finished = (answer: Answer, round: number) =>
  answer.verdict === 'pass' || answer.verdict === 'drop' || round === MAX_ROUNDS;

// How one review runs. `feedback`: a heal (the safety check's failures), which never drops the
// Short. `keep`: a live cut, whose Short is flagged for you instead of dropped.
type ReviewRun = { readonly feedback?: string | null; readonly keep?: boolean };

function ending(answer: Answer, entry: ShortEntry, { feedback = null, keep = false }: ReviewRun) {
  if (answer.verdict === 'pass' || feedback !== null) {
    return {};
  }
  const flag = `The editor would have dropped it: ${answer.reason}`;
  return keep
    ? { flags: [...(entry.flags ?? []), flag] }
    : { error: `dropped in review: ${answer.reason}` };
}

// Round 1 reviews the render; a fix or reframe is rendered and reviewed again; a Short still not
// passing after the last round is dropped. With `feedback` (a heal), it is never dropped: the
// latest render stays for the safety check to judge again.
export async function reviewer(
  ctx: WorkerContext,
  jobDir: string,
  cam: CamBox | null,
  llm: StepModel,
) {
  const ask = await reviewAsker(ctx, jobDir, llm);
  let render: Render | undefined;
  return async (entry: ShortEntry, how: ReviewRun = {}): Promise<ShortEntry> => {
    const feedback = how.feedback ?? null;
    const healing = feedback !== null;
    const logPath = await freshLog(jobDir, `review-${entry.nn}${healing ? '-heal' : ''}`);
    let intent = await finalIntent(jobDir, entry.nn);
    let current = entry;
    const issues: string[] = [...(entry.review?.issues ?? [])];
    for (let round = 1; ; round++) {
      // The check's feedback is for the first look; later rounds review the new render.
      const said = round === 1 ? feedback : null;
      const answer = await ask(current, intent, { round, logPath, feedback: said });
      issues.push(...answer.issues.map((i) => `round ${round}, ${i.atS} s: ${i.problem}`));
      const review = { rounds: round, issues };
      if (finished(answer, round)) {
        return { ...current, ...ending(answer, current, how), review };
      }
      render ??= await shortRenderer(ctx, jobDir, cam, llm);
      const next = await rerender(render, { jobDir, nn: entry.nn, intent, answer });
      intent = next.intent;
      current = { ...current, ...next.rendered, title: intent.meta.title, review };
      if ('error' in next.rendered) {
        return current;
      }
    }
  };
}

// What the review reads besides the Shorts list (the judge's heal reviews too).
export const REVIEW_INPUTS = [
  'metadata.json',
  'merged.json',
  'looks.json',
  candidatesFile('story'),
  ...TAG_INPUT_FILES,
];

// `keep`: a live cut, whose Short is never dropped here (it is flagged, and held for you).
export function reviewStep(
  ctx: WorkerContext,
  cam: CamBox | null,
  llm: StepModel = LLM_SETTINGS,
  keep = false,
): Step {
  const prompts = promptParams(['review-system', 'review'], llm);
  return {
    name: 'review',
    // 2: the reframe verdict (the framing director), 3 rounds.
    version: 2,
    params: { ...prompts, rounds: MAX_ROUNDS, cam, ...(keep ? { keep } : {}) },
    inputs: [SHORTS_LISTS.rendered, ...REVIEW_INPUTS],
    outputs: [SHORTS_LISTS.reviewed],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, SHORTS_LISTS.rendered), ShortsSchema);
      const review = await reviewer(ctx, jobDir, cam, llm);
      const reviewed: ShortEntry[] = [];
      for (const entry of shorts) {
        try {
          reviewed.push(entry.error === null ? await review(entry, { keep }) : entry);
        } catch (error) {
          // A review Claude could not answer in shape leaves the Short as rendered: the judge
          // still scores its visuals. Anything else (Claude unreachable) fails the step.
          if (!(error instanceof SchemaError)) {
            throw error;
          }
          ctx.log(`review ${entry.nn} failed: ${String(error)}`);
          reviewed.push({ ...entry, review: { rounds: 0, issues: [String(error)] } });
        }
      }
      await writeJson(join(jobDir, SHORTS_LISTS.reviewed), { shorts: reviewed });
    },
  };
}
