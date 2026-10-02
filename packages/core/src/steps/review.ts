// S10 visual review (product-plan §6): Claude looks at frames of each finished Short and passes it,
// fixes the edit (a revised intent: word indices, re-rendered and reviewed once more) or drops it.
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

const MAX_ROUNDS = 2;

// The edit a finished Short was rendered from: the review's fix, or the design.
export async function finalIntent(jobDir: string, nn: string): Promise<EdlIntent> {
  const fixed = join(jobDir, fixFile(nn));
  const file = existsSync(fixed) ? fixed : join(jobDir, intentFile(nn));
  return readJson(file, EdlIntentSchema);
}

// One review question: render the images of the Short's latest render and ask Claude.
async function reviewAsker(ctx: WorkerContext, jobDir: string, llm: StepModel) {
  const { title } = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { words, around } = await momentWords(jobDir);
  return async (entry: ShortEntry, intent: EdlIntent, round: number, logPath: string) => {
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
          round: round > 1 ? ' (second review, after your fix)' : '',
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

// Round 1 reviews the render; a fix is rendered and reviewed once more; a second fix drops it.
async function reviewer(ctx: WorkerContext, jobDir: string, cam: CamBox | null, llm: StepModel) {
  const ask = await reviewAsker(ctx, jobDir, llm);
  let render: Awaited<ReturnType<typeof shortRenderer>> | undefined;
  return async (entry: ShortEntry): Promise<ShortEntry> => {
    const logPath = await freshLog(jobDir, `review-${entry.nn}`);
    let intent = await finalIntent(jobDir, entry.nn);
    let current = entry;
    const issues: string[] = [];
    for (let round = 1; ; round++) {
      const answer = await ask(current, intent, round, logPath);
      issues.push(...answer.issues.map((i) => `round ${round}, ${i.atS} s: ${i.problem}`));
      const review = { rounds: round, issues };
      if (answer.verdict === 'pass') {
        return { ...current, review };
      }
      if (answer.verdict === 'drop' || !answer.intent || round === MAX_ROUNDS) {
        return { ...current, error: `dropped in review: ${answer.reason}`, review };
      }
      intent = answer.intent;
      await writeJson(join(jobDir, fixFile(entry.nn)), intent);
      render ??= await shortRenderer(ctx, jobDir, cam);
      const rendered = await render(entry.nn, intent);
      current = { ...current, ...rendered, title: intent.meta.title, review };
      if ('error' in rendered) {
        return current;
      }
    }
  };
}

export function reviewStep(
  ctx: WorkerContext,
  cam: CamBox | null,
  llm: StepModel = LLM_SETTINGS,
): Step {
  return {
    name: 'review',
    version: 1,
    params: { ...promptParams(['review-system', 'review'], llm), rounds: MAX_ROUNDS, cam },
    inputs: [
      SHORTS_LISTS.rendered,
      'metadata.json',
      'merged.json',
      candidatesFile('story'),
      ...TAG_INPUT_FILES,
    ],
    outputs: [SHORTS_LISTS.reviewed],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, SHORTS_LISTS.rendered), ShortsSchema);
      const review = await reviewer(ctx, jobDir, cam, llm);
      const reviewed: ShortEntry[] = [];
      for (const entry of shorts) {
        try {
          reviewed.push(entry.error === null ? await review(entry) : entry);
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
