// The look (Phase 17), between merge and rank: Claude sees contact sheets of each mostly silent
// moment and says what happens on screen, so the text-only steps after it can judge a moment
// without words. Its answer is a tag on the transcript ([SEEN …], tagged-transcript.ts). A link's job
// has no video yet: it downloads the looked-at windows at 480p first and deletes them after.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type Look,
  lookAnswerSchema,
  MediaSchema,
  type MergedCandidate,
  MergedSchema,
  MetadataSchema,
  type SentenceRange,
  type StepModel,
  type Transcript,
  type VideoSection,
} from '@snipster/shared';
import { MediaError, SchemaError } from '../errors.ts';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { sheetArgs, sheetsOf, tileTimes } from '../look/sheet.ts';
import { locate, sectionRanges } from '../media/sections.ts';
import { readVideoIndex, type VideoMode } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import type { WorkerContext } from '../worker.ts';
import {
  candidatesFile,
  freshLog,
  LLM_SETTINGS,
  namedTagger,
  promptParams,
  TAG_INPUT_FILES,
} from './discover.ts';
import { fetchSections, LOOK_FORMAT } from './fetch-video.ts';
import { candidateText } from './rank.ts';
import { installFont } from './shorts.ts';

const LOOKS_FILE = 'looks.json';
// A moment is looked at when at least half its seconds have no speech; the best few only, since
// each look is a Claude call with images.
const MIN_SILENT_SHARE = 0.5;
const MAX_LOOKS = 8;

const imagesDir = (id: string) => `look/${id}`;
// A link's looked-at windows, deleted once the looks are done.
const LOOK_VIDEO = 'look/video';

function silentShare(transcript: Transcript, ranges: readonly SentenceRange[]): number {
  const sentences = ranges.flatMap((r) => transcript.sentences.slice(r.from, r.to + 1));
  const seconds = (all: typeof sentences) => all.reduce((sum, s) => sum + s.end - s.start, 0);
  const total = seconds(sentences);
  return total > 0 ? seconds(sentences.filter((s) => s.silent)) / total : 0;
}

const lookedAt = (transcript: Transcript, candidates: readonly MergedCandidate[]) =>
  candidates
    .filter((c) => silentShare(transcript, c.ranges) >= MIN_SILENT_SHARE)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, MAX_LOOKS);

// The moment's word (or tick) playing at a source time: the last one to start by then.
function wordAt(transcript: Transcript, candidate: MergedCandidate, atS: number): number {
  const words = candidate.ranges.flatMap((r) => {
    const from = transcript.sentences[r.from]?.firstWord ?? 0;
    const to = transcript.sentences[r.to]?.lastWord ?? -1;
    return transcript.words.slice(from, to + 1);
  });
  return (words.findLast((w) => w.start <= atS) ?? words[0])?.index ?? 0;
}

const sentenceOf = (transcript: Transcript, word: number) =>
  transcript.sentences.find((s) => s.firstWord <= word && word <= s.lastWord)?.index ?? 0;

type Job = {
  readonly ctx: WorkerContext;
  readonly jobDir: string;
  readonly transcript: Transcript;
  readonly sections: readonly VideoSection[];
  readonly prompt: (c: MergedCandidate, images: readonly string[], tiles: number) => string;
  readonly llm: StepModel;
};

// The moment's contact sheets, made fresh: their paths and the source time of each tile.
async function sheets(job: Job, candidate: MergedCandidate) {
  const dir = imagesDir(candidate.id);
  await rm(join(job.jobDir, dir), { recursive: true, force: true });
  await mkdir(join(job.jobDir, dir), { recursive: true });
  const times = tileTimes(candidate.spans);
  const images: string[] = [];
  for (const [i, numbers] of sheetsOf(times.length).entries()) {
    const tiles = numbers.map((n) => {
      const atS = times[n - 1] ?? 0;
      return { n, atS, ...locate(job.sections, atS, atS) };
    });
    const output = `${dir}/sheet-${i + 1}.jpg`;
    await runChecked(job.ctx.run, 'ffmpeg', sheetArgs(tiles, output), {
      cwd: job.jobDir,
      timeoutMs: 5 * 60_000,
    });
    images.push(join(job.jobDir, output));
  }
  return { images, times };
}

async function lookOne(job: Job, candidate: MergedCandidate): Promise<Look> {
  const { images, times } = await sheets(job, candidate);
  const answer = await runLlm(
    {
      schema: lookAnswerSchema(times.length),
      systemPrompt: promptText('look-system'),
      prompt: job.prompt(candidate, images, times.length),
      imagesDir: join(job.jobDir, imagesDir(candidate.id)),
      logPath: await freshLog(job.jobDir, `look-${candidate.id}`),
      ...job.llm,
    },
    job.ctx.run,
  );
  const payoffS = answer.payoffTile === null ? null : (times[answer.payoffTile - 1] ?? null);
  const payoffAt = payoffS === null ? null : wordAt(job.transcript, candidate, payoffS);
  return {
    id: candidate.id,
    sentence:
      payoffAt === null ? (candidate.ranges[0]?.from ?? 0) : sentenceOf(job.transcript, payoffAt),
    seen: answer.seen,
    visible: answer.visible,
    payoffAt,
  };
}

type Source = { readonly mode: VideoMode; readonly url: string };

// The video the tiles come from: the whole file, or for a link the moments' windows, downloaded.
async function videoOf(
  ctx: WorkerContext,
  jobDir: string,
  source: Source,
  chosen: MergedCandidate[],
) {
  if (source.mode === 'full') {
    return (await readVideoIndex(jobDir)).sections;
  }
  const { durationS } = await readJson(join(jobDir, 'media.json'), MediaSchema);
  const ranges = sectionRanges(
    chosen.flatMap((c) => c.spans),
    durationS,
  );
  // A run the PC killed can leave old windows behind; yt-dlp would keep a file of the same name.
  await rm(join(jobDir, LOOK_VIDEO), { recursive: true, force: true });
  await mkdir(join(jobDir, LOOK_VIDEO), { recursive: true });
  return fetchSections(ctx, jobDir, {
    url: source.url,
    ranges,
    dir: LOOK_VIDEO,
    format: LOOK_FORMAT,
    skipUnusable: true,
  });
}

async function lookAll(ctx: WorkerContext, jobDir: string, source: Source, llm: StepModel) {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { inputs, text } = await namedTagger(jobDir);
  const chosen = lookedAt(inputs.transcript, candidates);
  if (!chosen.length) {
    return [];
  }
  await installFont(jobDir);
  const job: Job = {
    ctx,
    jobDir,
    transcript: inputs.transcript,
    sections: await videoOf(ctx, jobDir, source, chosen),
    prompt: (candidate, images, tiles) =>
      renderPrompt('look', {
        title: metadata.title,
        channel: metadata.channel ?? 'unknown',
        tiles,
        candidate: candidateText(candidate, text.range),
        images: images.map((path) => `- ${path}`).join('\n'),
      }),
    llm,
  };
  const looks: Look[] = [];
  for (const candidate of chosen) {
    try {
      looks.push(await lookOne(job, candidate));
    } catch (error) {
      // One answer out of shape, or a link's window that couldn't be used, costs only that look;
      // anything else stops the job.
      if (!(error instanceof SchemaError || error instanceof MediaError)) {
        throw error;
      }
      ctx.log(`No look at ${candidate.id}: ${error.message}`);
    }
  }
  return looks;
}

const params = (mode: VideoMode, url: string, llm: StepModel) => {
  const own = { ...promptParams(['look-system', 'look'], llm), mode };
  return mode === 'full' ? own : { ...own, url, format: LOOK_FORMAT };
};

const inputs = (mode: VideoMode) =>
  mode === 'full'
    ? ['metadata.json', 'probe.json', candidatesFile('story'), ...TAG_INPUT_FILES, 'source.mp4']
    : ['metadata.json', 'media.json', candidatesFile('story'), ...TAG_INPUT_FILES, 'audio.wav'];

// `url`: the link a sections-mode job downloads its windows from (unused for a whole file).
export function lookStep(
  ctx: WorkerContext,
  mode: VideoMode,
  url: string,
  llm: StepModel = LLM_SETTINGS,
): Step {
  return {
    name: 'look',
    version: 1,
    params: params(mode, url, llm),
    inputs: ['merged.json', ...inputs(mode)],
    outputs: [LOOKS_FILE],
    run: async (jobDir) => {
      // A look from an earlier run must not show in this run's own prompts.
      await rm(join(jobDir, LOOKS_FILE), { force: true });
      try {
        const looks = await lookAll(ctx, jobDir, { mode, url }, llm);
        await writeJson(join(jobDir, LOOKS_FILE), { looks });
      } finally {
        await rm(join(jobDir, LOOK_VIDEO), { recursive: true, force: true });
      }
    },
  };
}
