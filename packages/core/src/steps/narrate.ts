// Narrate (16a): speaks every narration line of the job's designed Shorts in the channel's voice,
// between design and render. ComfyUI runs only for this step (narration/comfy.ts). A line already
// spoken in this voice keeps its clip, so a re-render never speaks it again.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  EdlIntentSchema,
  NarrationFileSchema,
  ShortsSchema,
  SpeakOutputSchema,
  type SpokenLine,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import type { Comfy } from '../narration/comfy.ts';
import { runWorker, type WorkerContext } from '../worker.ts';
import { intentFile } from './design.ts';

export const NARRATION_FILE = 'narration.json';
const CLIPS = 'narration';
// Breeze needs ~46 s per second of speech on the 6 GB card, up to 3 tries a line.
const PER_LINE_MS = 30 * 60_000;
const LOAD_MS = 30 * 60_000;

// The picked narrator voice: its reference clip, the words spoken in it, and what changes when a
// new voice is picked (the daemon gives the clip's size and mtime).
type Voice = { readonly reference: string; readonly text: string; readonly key: string };
export type Narrator = { readonly voice: Voice; readonly comfy: Comfy };

// The distinct lines of the Shorts design made.
async function designedLines(jobDir: string): Promise<string[]> {
  const { shorts } = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
  const intents = await Promise.all(
    shorts
      .filter((s) => s.error === null)
      .map((s) => readJson(join(jobDir, intentFile(s.nn)), EdlIntentSchema)),
  );
  return [...new Set(intents.flatMap((i) => i.narration.map((line) => line.text)))];
}

// Lines spoken earlier in this voice whose clip is still there.
async function spokenBefore(jobDir: string, voice: Voice): Promise<Map<string, SpokenLine>> {
  const path = join(jobDir, NARRATION_FILE);
  if (!existsSync(path)) {
    return new Map();
  }
  const { lines } = await readJson(path, NarrationFileSchema);
  const kept = lines.filter(
    (l) => l.file === clipFile(voice, l.text) && existsSync(join(jobDir, l.file)),
  );
  return new Map(kept.map((l) => [l.text, l]));
}

// A clip's name holds its voice and text, so a new voice speaks every line again.
function clipFile(voice: Voice, text: string): string {
  const hash = createHash('sha256').update(`${voice.key}\n${text}`).digest('hex');
  return `${CLIPS}/${hash.slice(0, 16)}.flac`;
}

async function speakLines(
  ctx: WorkerContext,
  jobDir: string,
  narrator: Narrator,
  texts: readonly string[],
): Promise<SpokenLine[]> {
  const { voice, comfy } = narrator;
  await mkdir(join(jobDir, CLIPS), { recursive: true });
  const clips = texts.map((text) => ({ text, file: clipFile(voice, text) }));
  const request = join(jobDir, CLIPS, 'request.json');
  const result = join(jobDir, CLIPS, 'spoken.json');
  await writeJson(request, {
    server: comfy.url,
    reference: voice.reference,
    referenceText: voice.text,
    lines: clips.map((c) => ({ text: c.text, file: join(jobDir, c.file) })),
  });
  ctx.log(`narrate: starting ComfyUI to speak ${texts.length} lines`);
  const stop = await comfy.start(ctx.run);
  try {
    await runWorker(ctx, 'speak', [request, result], LOAD_MS + texts.length * PER_LINE_MS);
  } finally {
    await stop();
    ctx.log('narrate: ComfyUI stopped');
  }
  const { lines } = await readJson(result, SpeakOutputSchema);
  return clips.map((clip, i) => {
    const line = lines[i];
    if (!line) {
      throw new Error(`speak gave ${lines.length} clips for ${texts.length} lines`);
    }
    return { ...clip, ...line };
  });
}

// Where a job's lines come from: the designed Shorts, or a compilation's pick (16e).
export type LinesSource = {
  readonly inputs: readonly string[];
  readonly texts: (jobDir: string) => Promise<string[]>;
};
const DESIGNED: LinesSource = { inputs: ['shorts/index.json'], texts: designedLines };

// `narrator` null (no voice picked, or narration off in Settings): the Shorts stay unnarrated.
export function narrateStep(
  ctx: WorkerContext,
  narrator: Narrator | null,
  source: LinesSource = DESIGNED,
): Step {
  return {
    name: 'narrate',
    version: 1,
    params: { voice: narrator?.voice.key ?? null },
    inputs: [...source.inputs],
    outputs: [NARRATION_FILE],
    run: async (jobDir) => {
      const texts = narrator ? await source.texts(jobDir) : [];
      if (!narrator || !texts.length) {
        await writeJson(join(jobDir, NARRATION_FILE), { lines: [] });
        return;
      }
      const before = await spokenBefore(jobDir, narrator.voice);
      const missing = texts.filter((t) => !before.has(t));
      const spoken = missing.length ? await speakLines(ctx, jobDir, narrator, missing) : [];
      const lines = [...texts.flatMap((t) => before.get(t) ?? []), ...spoken];
      await writeJson(join(jobDir, NARRATION_FILE), { lines });
    },
  };
}
