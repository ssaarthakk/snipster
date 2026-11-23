// A compilation job's steps (16e, ADR-0014): Claude picks the clips (comp.json), the narrator
// speaks their lines, the music step gives a bed, and compose joins and renders the Short. The
// candidates are finished Shorts of other jobs, found by the daemon.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type ClipWord,
  type CompCandidate,
  type CompFile,
  CompFileSchema,
  compilationSchema,
  NarrationFileSchema,
  type StepModel,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { runChecked } from '../proc.ts';
import { freshLog, promptParams } from '../steps/discover.ts';
import { MUSIC_FILE, musicStep } from '../steps/music.ts';
import { NARRATION_FILE, type Narrator, narrateStep } from '../steps/narrate.ts';
import { installFont, renderShort, SHORTS_LISTS } from '../steps/shorts.ts';
import type { WorkerContext } from '../worker.ts';
import type { Credit } from '../youtube/upload.ts';
import { compEdl, joinArgs } from './compose.ts';

const COMP_FILE = 'comp.json';
// A compilation's link: one per day (the daemon's tick).
export const COMP_PREFIX = 'comp:';
export const isCompilation = (source: string) => source.startsWith(COMP_PREFIX);
const NN = '01';
const compShort = (title: string) => ({ nn: NN, candidateId: 'compilation', error: null, title });
// A ranking needs 5 (the daemon queues a compilation only then); fewer can't make one.
const MIN_CANDIDATES = 5;
// A stretch starts just before its first word and rings out after its last.
const LEAD_S = 0.1;
const TAIL_S = 0.35;
// A line of the prompt starts after a pause this long.
const LINE_GAP_S = 0.7;

// One clip as Claude reads it: its words with their indices, a line per pause with its start and
// end. With only the start, Claude could not tell how long a stretch ending on a line runs.
function clipText(c: CompCandidate): string {
  const lines: { start: number; end: number; words: string[] }[] = [];
  c.words.forEach((w, i) => {
    const line = lines.at(-1);
    const word = `${w.text}{${i}}`;
    if (!line || w.start - line.end > LINE_GAP_S) {
      lines.push({ start: w.start, end: w.end, words: [word] });
    } else {
      line.end = w.end;
      line.words.push(word);
    }
  });
  const text = lines.map(
    (l) => `\n(${l.start.toFixed(1)}–${l.end.toFixed(1)} s) ${l.words.join(' ')}`,
  );
  return `[${c.id}] "${c.title}" by ${c.streamer}${text.join('')}`;
}

// The stretch's seconds in its clean copy, never into the next word.
function stretch(words: readonly ClipWord[], from: number, to: number) {
  const next = words[to + 1]?.start ?? Number.POSITIVE_INFINITY;
  const end = Math.min(next, (words[to]?.end ?? 0) + TAIL_S);
  return { start: Math.max(0, (words[from]?.start ?? 0) - LEAD_S), end };
}

function pickStep(ctx: WorkerContext, candidates: readonly CompCandidate[], llm: StepModel): Step {
  return {
    name: 'pick',
    // 2: the title's red word (titleAccent).
    version: 2,
    params: { ...promptParams(['compile-system', 'compile'], llm), candidates },
    inputs: [],
    outputs: [COMP_FILE, 'shorts/index.json'],
    run: async (jobDir) => {
      if (candidates.length < MIN_CANDIDATES) {
        throw new Error(
          `only ${candidates.length} finished Shorts to pick from; a compilation needs ${MIN_CANDIDATES}`,
        );
      }
      const pick = await runLlm(
        {
          schema: compilationSchema(candidates),
          systemPrompt: promptText('compile-system'),
          prompt: renderPrompt('compile', {
            count: candidates.length,
            clips: candidates.map(clipText).join('\n\n'),
          }),
          logPath: await freshLog(jobDir, 'pick'),
          ...llm,
        },
        ctx.run,
      );
      const byId = new Map(candidates.map((c) => [c.id, c]));
      const clips = pick.clips.map(({ clip, from, to, ...shown }) => {
        const c = byId.get(clip);
        return {
          file: c?.file ?? '',
          streamer: c?.streamer ?? '',
          url: c?.url ?? '',
          ...stretch(c?.words ?? [], from, to),
          ...shown,
        };
      });
      const comp: CompFile = { ...pick, clips };
      await writeJson(join(jobDir, COMP_FILE), comp);
      await mkdir(join(jobDir, 'shorts'), { recursive: true });
      await writeJson(join(jobDir, 'shorts', 'index.json'), {
        shorts: [compShort(pick.meta.title)],
      });
    },
  };
}

const compLines = {
  inputs: [COMP_FILE],
  texts: async (jobDir: string) => {
    const { clips } = await readJson(join(jobDir, COMP_FILE), CompFileSchema);
    return clips.flatMap((c) => (c.narration ? [c.narration] : []));
  },
};

const composeStep = (ctx: WorkerContext): Step => ({
  name: 'compose',
  // 2: TikTok-style text, coloured ranking list.
  version: 2,
  params: {},
  inputs: [COMP_FILE, NARRATION_FILE, MUSIC_FILE],
  outputs: [SHORTS_LISTS.rendered],
  run: async (jobDir) => {
    const comp = await readJson(join(jobDir, COMP_FILE), CompFileSchema);
    const { lines } = await readJson(join(jobDir, NARRATION_FILE), NarrationFileSchema);
    await runChecked(ctx.run, 'ffmpeg', joinArgs(comp), { cwd: jobDir, timeoutMs: 20 * 60_000 });
    const edl = compEdl(comp, lines);
    const probe = { durationS: edl.durationS, ...edl.source, fps: edl.fps, reencoded: false };
    await writeJson(join(jobDir, 'probe.json'), probe);
    await installFont(jobDir);
    await renderShort(ctx, jobDir, NN, edl);
    const short = { ...compShort(comp.meta.title), durationS: edl.durationS };
    await writeJson(join(jobDir, SHORTS_LISTS.rendered), { shorts: [short] });
  },
});

// A compilation credits every stream it cuts from, its streamers first.
export async function compilationCredit(jobDir: string): Promise<Credit> {
  const { clips } = await readJson(join(jobDir, COMP_FILE), CompFileSchema);
  const unique = (values: string[]) => [...new Set(values)];
  return {
    title: unique(clips.map((c) => c.streamer)).join(', '),
    url: unique(clips.map((c) => c.url)).join(' · '),
    channel: null,
  };
}

export type CompilationOptions = {
  readonly candidates: readonly CompCandidate[];
  readonly llm: StepModel;
  readonly narrator: Narrator | null;
  readonly music: string | null;
};

export const compilationSteps = (ctx: WorkerContext, options: CompilationOptions): Step[] => [
  pickStep(ctx, options.candidates, options.llm),
  narrateStep(ctx, options.narrator, compLines),
  musicStep(ctx, options.music),
  composeStep(ctx),
];
