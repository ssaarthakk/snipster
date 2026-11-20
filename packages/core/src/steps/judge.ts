// S11 final judge (product-plan §6), a safety gate: a separate, strict call lists each reviewed
// Short's failures from its frames, words and title only (never the design's or the review's
// reasoning); code turns them into post / hold, with at most 4 posts per video. A held Short is
// healed once: its failures go back to the editor (the review), and a new edit is judged again.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type CamBox,
  type EdlIntent,
  JudgeAnswerSchema,
  type Judgement,
  type Metadata,
  MetadataSchema,
  type ShortEntry,
  ShortsSchema,
  type StepModel,
  TranscriptSchema,
  type Word,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { reviewDir } from '../review/images.ts';
import { capPosts, judgementOf } from '../review/verdict.ts';
import type { WorkerContext } from '../worker.ts';
import { freshLog, LLM_SETTINGS, promptParams } from './discover.ts';
import { finalIntent, REVIEW_INPUTS, reviewer } from './review.ts';
import { SHORTS_LISTS } from './shorts.ts';

// The Short's words in playing order: the hook, then the segments. Ticks have no words.
function spokenText(words: readonly Word[], intent: EdlIntent): string {
  const ranges = [...(intent.hook ? [intent.hook] : []), ...intent.segments];
  return ranges
    .map((r) => {
      const spoken = words.slice(r.from, r.to + 1).filter((w) => !w.silent);
      return spoken.length ? spoken.map((w) => w.text).join(' ') : '(no speech)';
    })
    .join('\n');
}

type Source = {
  readonly metadata: Metadata;
  readonly words: readonly Word[];
  readonly llm: StepModel;
};

// The order the review looks at them too: the contact sheet, the first frame, then caption frames.
const imageOrder = (name: string) => (name === 'sheet.jpg' ? 0 : name === 'first.jpg' ? 1 : 2);

// What the judge sees of a Short: its frames, words, title and on-screen text, never why it was
// made. Our Shorts and the audience benchmark's are judged through this same call.
export type JudgeInput = {
  readonly video: string;
  readonly channel: string;
  readonly durationS: number;
  readonly title: string;
  readonly hookText: string | null;
  readonly description: string;
  readonly spoken: string;
  readonly imagesDir: string;
  readonly logPath: string;
};

export async function askJudge(
  ctx: WorkerContext,
  input: JudgeInput,
  llm: StepModel = LLM_SETTINGS,
): Promise<Judgement> {
  const names = (await readdir(input.imagesDir)).sort(
    (a, b) => imageOrder(a) - imageOrder(b) || a.localeCompare(b),
  );
  const scores = await runLlm(
    {
      schema: JudgeAnswerSchema,
      systemPrompt: promptText('judge-system'),
      prompt: renderPrompt('judge', {
        video: input.video,
        channel: input.channel,
        durationS: input.durationS.toFixed(1),
        shortTitle: input.title,
        hookText: input.hookText ?? '(none)',
        description: input.description,
        images: names.map((name) => `- ${join(input.imagesDir, name)}`).join('\n'),
        spoken: input.spoken,
      }),
      imagesDir: input.imagesDir,
      logPath: input.logPath,
      ...llm,
    },
    ctx.run,
  );
  return judgementOf(scores);
}

// The judge's failures, then the checks the moment failed earlier (merge, grade, review): each one
// holds the Short, so you decide instead of it being dropped or posted unseen.
const withFlags = (judge: Judgement, flags: readonly string[] = []): Judgement =>
  judgementOf({
    ...judge,
    failures: [...judge.failures, ...flags.map((detail) => ({ kind: 'moment' as const, detail }))],
  });

// What the editor can fix: the judge's own failures. A `moment` flag is about the moment picked.
const fixable = (judge: Judgement) => judge.failures.filter((f) => f.kind !== 'moment');

async function judgeShort(ctx: WorkerContext, jobDir: string, source: Source, entry: ShortEntry) {
  const intent = await finalIntent(jobDir, entry.nn);
  const judge = await askJudge(
    ctx,
    {
      video: source.metadata.title,
      channel: source.metadata.channel ?? 'unknown',
      durationS: entry.durationS ?? 0,
      title: intent.meta.title,
      hookText: intent.hookText,
      description: intent.meta.description,
      spoken: spokenText(source.words, intent),
      imagesDir: join(jobDir, reviewDir(entry.nn)),
      logPath: await freshLog(jobDir, `judge-${entry.nn}`),
    },
    source.llm,
  );
  return withFlags(judge, entry.flags);
}

// The editor that heals held Shorts: the channel's cam box and the review's model.
export type Heal = { readonly cam: CamBox | null; readonly llm: StepModel };

type Judged = { readonly entry: ShortEntry; readonly judge: Judgement };
// A Short the judge never saw (dropped earlier): capPosts skips it, so this never posts.
const UNJUDGED: Judgement = { failures: [], summary: '', verdict: 'hold' };

const failureText = (judge: Judgement) =>
  fixable(judge)
    .map((f) => `${f.kind}: ${f.detail}`)
    .join('\n');

// A Short held for failures goes back to the editor once; if it was rendered anew, it is judged
// again (`healed` when that passes). It stays as it was when the editor changed nothing.
async function healer(ctx: WorkerContext, jobDir: string, source: Source, heal: Heal) {
  const review = await reviewer(ctx, jobDir, heal.cam, heal.llm);
  return async (held: Judged): Promise<Judged> => {
    const redone = await review(held.entry, { feedback: failureText(held.judge) });
    // One round: the editor passed it as it was, so there is nothing new to judge.
    if ((redone.review?.rounds ?? 1) === 1 || redone.error !== null) {
      return held;
    }
    const judge = await judgeShort(ctx, jobDir, source, redone);
    // Healed: the editor fixed all the judge found (the moment's own flags may still hold it).
    return { entry: { ...redone, healed: fixable(judge).length === 0 }, judge };
  };
}

async function readSource(jobDir: string, llm: StepModel): Promise<Source> {
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { words } = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
  return { metadata, words, llm };
}

// Each Short's judgement in ranking order, the cap applied last (a healed Short can post).
async function writeJudged(jobDir: string, judged: readonly Judged[], maxPosts: number) {
  const capped = capPosts(
    judged.map((j) => (j.entry.error === null ? j.judge : null)),
    maxPosts,
  );
  const shorts = judged.map(({ entry }, i) => {
    const judge = capped[i];
    return judge ? { ...entry, judge } : entry;
  });
  await writeJson(join(jobDir, SHORTS_LISTS.judged), { shorts });
}

export type JudgeOptions = {
  // From the app's settings: the judge's model, and posts per video.
  readonly llm: StepModel;
  readonly maxPosts: number;
  // How held Shorts are healed (null: they stay held as judged).
  readonly heal: Heal | null;
};

export function judgeStep(ctx: WorkerContext, options: JudgeOptions): Step {
  const { llm, maxPosts, heal } = options;
  return {
    name: 'judge',
    // 2: held Shorts are healed once.
    version: 2,
    params: { ...promptParams(['judge-system', 'judge'], llm), maxPosts, heal },
    inputs: [SHORTS_LISTS.reviewed, 'transcript.json', ...REVIEW_INPUTS],
    outputs: [SHORTS_LISTS.judged],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, SHORTS_LISTS.reviewed), ShortsSchema);
      const source = await readSource(jobDir, llm);
      const healShort = heal ? await healer(ctx, jobDir, source, heal) : null;
      const judged: Judged[] = [];
      for (const entry of shorts) {
        if (entry.error !== null) {
          judged.push({ entry, judge: UNJUDGED });
          continue;
        }
        const first = { entry, judge: await judgeShort(ctx, jobDir, source, entry) };
        const held = fixable(first.judge).length > 0 && healShort;
        judged.push(held ? await healShort(first) : first);
      }
      await writeJudged(jobDir, judged, maxPosts);
    },
  };
}

// "Fix & recheck" on a Short the safety check held: heal it once now, and write the job's
// judged.json again (the cap included). Returns the Short's new judgement.
export async function healHeld(
  ctx: WorkerContext,
  jobDir: string,
  nn: string,
  options: JudgeOptions & { readonly heal: Heal },
): Promise<Judgement> {
  const { shorts } = await readJson(join(jobDir, SHORTS_LISTS.judged), ShortsSchema);
  const heal = await healer(ctx, jobDir, await readSource(jobDir, options.llm), options.heal);
  const judged: Judged[] = [];
  for (const entry of shorts) {
    const judge = entry.judge ?? UNJUDGED;
    const held = entry.nn === nn && entry.error === null && fixable(judge).length > 0;
    judged.push(held ? await heal({ entry, judge }) : { entry, judge });
  }
  await writeJudged(jobDir, judged, options.maxPosts);
  const found = judged.find((j) => j.entry.nn === nn);
  if (!found) {
    throw new Error(`Short ${nn} is not in ${SHORTS_LISTS.judged}`);
  }
  return found.judge;
}
