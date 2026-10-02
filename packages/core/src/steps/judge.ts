// S11 final judge (product-plan §6): a separate, strict call scores each reviewed Short on a rubric
// from its frames, words and title only (never the design's or the review's reasoning); code turns
// the scores into post / hold / reject, with at most 4 posts per video.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DEFAULT_SETTINGS,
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
import { finalIntent } from './review.ts';
import { SHORTS_LISTS } from './shorts.ts';

// The Short's words in playing order: the hook, then the segments.
function spokenText(words: readonly Word[], intent: EdlIntent): string {
  const ranges = [...(intent.hook ? [intent.hook] : []), ...intent.segments];
  return ranges
    .map((r) =>
      words
        .slice(r.from, r.to + 1)
        .map((w) => w.text)
        .join(' '),
    )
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

async function judgeShort(ctx: WorkerContext, jobDir: string, source: Source, entry: ShortEntry) {
  const intent = await finalIntent(jobDir, entry.nn);
  return askJudge(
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
}

// `llm` and `maxPosts` come from the app's settings: the model, and posts per video.
export function judgeStep(
  ctx: WorkerContext,
  llm: StepModel = LLM_SETTINGS,
  maxPosts: number = DEFAULT_SETTINGS.postsPerVideo,
): Step {
  return {
    name: 'judge',
    version: 1,
    params: { ...promptParams(['judge-system', 'judge'], llm), maxPosts },
    inputs: [SHORTS_LISTS.reviewed, 'metadata.json', 'transcript.json'],
    outputs: [SHORTS_LISTS.judged],
    run: async (jobDir) => {
      const { shorts } = await readJson(join(jobDir, SHORTS_LISTS.reviewed), ShortsSchema);
      const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
      const { words } = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
      const judgements: (Judgement | null)[] = [];
      for (const entry of shorts) {
        judgements.push(
          entry.error === null
            ? await judgeShort(ctx, jobDir, { metadata, words, llm }, entry)
            : null,
        );
      }
      const capped = capPosts(judgements, maxPosts);
      const judged = shorts.map((entry, i) => {
        const judge = capped[i];
        return judge ? { ...entry, judge } : entry;
      });
      await writeJson(join(jobDir, SHORTS_LISTS.judged), { shorts: judged });
    },
  };
}
