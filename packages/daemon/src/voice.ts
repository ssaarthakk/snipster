// Settings › Narrator (16a): Breeze designs candidate narrator voices (VoiceDesign), and the one you
// pick becomes the reference every narration line is cloned from, so the channel has one voice.
// Breeze has no preset speakers. A designed voice imitates no real person (ADR-0013).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  breezeInstalled,
  type Comfy,
  localComfy,
  type Narrator,
  runWorker,
  type WorkerContext,
} from '@snipster/core';
import { type Settings, VoiceReferenceSchema, type VoiceState } from '@snipster/shared';

const CANDIDATES = [1, 2, 3, 4];
// The voice the user asked for (2026-11-17): American, no Indian accent.
const INSTRUCTION =
  'A young American male gaming YouTuber narrating a Short: energetic, confident and clear, ' +
  'with a General American accent.';
// What each candidate says; the picked one's words go with it as the reference text.
const SAMPLE =
  'Nobody in chat saw this coming. He drove straight into the police station, and then it got so much worse. Watch this.';
// ~46 s of work per second of speech: about 6 minutes per candidate (an 8 s sample: lasttake's first
// clone came from 8.4 s, and Breeze takes up to 20 s).
const DESIGN_TIMEOUT_MS = 2 * 60 * 60_000;

const voiceDir = (dataDir: string) => join(dataDir, 'voice');
export const candidateFile = (dataDir: string, n: number) =>
  join(voiceDir(dataDir), 'candidates', `${n}.flac`);
const referenceFile = (dataDir: string) => join(voiceDir(dataDir), 'reference.flac');
const pickedFile = (dataDir: string) => join(voiceDir(dataDir), 'reference.json');

function readPicked(dataDir: string) {
  const path = pickedFile(dataDir);
  return existsSync(path)
    ? VoiceReferenceSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
    : null;
}

// The job's narrator, or null when narration is off or no voice was picked yet.
export function narratorFor(settings: Settings, dataDir: string): Narrator | null {
  const reference = referenceFile(dataDir);
  const picked = readPicked(dataDir);
  if (!settings.narration.enabled || !picked || !existsSync(reference)) {
    return null;
  }
  const { size, mtimeMs } = statSync(reference);
  return {
    voice: { reference, text: picked.text, key: `${size}-${mtimeMs}` },
    comfy: localComfy(),
  };
}

type VoiceDeps = {
  readonly dataDir: string;
  readonly ctx: WorkerContext;
  readonly comfy: Comfy;
  // A job is running: it holds the graphics card.
  readonly busy: () => boolean;
};

async function designAll({ dataDir, ctx, comfy }: VoiceDeps): Promise<void> {
  const dir = join(voiceDir(dataDir), 'candidates');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const request = join(dir, 'request.json');
  const files = CANDIDATES.map((n) => candidateFile(dataDir, n));
  await writeFile(
    request,
    JSON.stringify({ server: comfy.url, instruction: INSTRUCTION, text: SAMPLE, files }),
  );
  const stop = await comfy.start(ctx.run);
  try {
    await runWorker(ctx, 'voice-design', [request], DESIGN_TIMEOUT_MS);
  } finally {
    await stop();
  }
}

// ponytail: a job the night window starts during a design shares the 6 GB card with it; design in
// the day, or queue it with the jobs if that ever bites.
export function createVoiceDesigner(deps: VoiceDeps) {
  let designing = false;
  let error: string | null = null;
  const { dataDir } = deps;
  return {
    state: (): VoiceState => ({
      installed: breezeInstalled(),
      candidates: CANDIDATES.filter((n) => existsSync(candidateFile(dataDir, n))),
      picked: readPicked(dataDir)?.candidate ?? null,
      designing,
      error,
    }),
    // Starts designing in the background; a reason when it can't start.
    design: (): string | null => {
      if (designing) {
        return 'voices are being designed already';
      }
      if (deps.busy()) {
        return 'a job is using the graphics card: try again once the queue is idle';
      }
      designing = true;
      error = null;
      void (async () => {
        try {
          await designAll(deps);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        } finally {
          designing = false;
        }
      })();
      return null;
    },
    pick: async (n: number): Promise<boolean> => {
      if (!existsSync(candidateFile(dataDir, n))) {
        return false;
      }
      await copyFile(candidateFile(dataDir, n), referenceFile(dataDir));
      await writeFile(pickedFile(dataDir), JSON.stringify({ candidate: n, text: SAMPLE }));
      return true;
    },
  };
}
export type VoiceDesigner = ReturnType<typeof createVoiceDesigner>;
