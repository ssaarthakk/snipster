// S5 discover (three Claude passes, one lens each) and S6 merge (product-plan §6 S5, S6).
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AudioEventsSchema,
  type DiscoverOutput,
  DiscoverOutputSchema,
  discoverSchema,
  LENSES,
  type Lens,
  MetadataSchema,
  ShotsSchema,
  SignalsSchema,
  SourceInfoSchema,
  type StyleProfile,
  TranscriptSchema,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { discoveryParts } from '../moments/chunks.ts';
import { mergeCandidates } from '../moments/merge.ts';
import { clock, TAGGER_VERSION, type TagInputs, tagger } from '../moments/tagged-transcript.ts';
import { nicheLens } from '../style/prompt.ts';
import type { WorkerContext } from '../worker.ts';

// Per-step model settings until the Settings screen exists (product-plan §7).
export const LLM_SETTINGS = { model: 'opus', effort: 'high' } as const;

// Long channel descriptions are mostly links and sponsors.
const MAX_DESCRIPTION = 2000;

export const TAG_INPUT_FILES = [
  'transcript.json',
  'signals.json',
  'audio_events.json',
  'shots.json',
];

export async function loadTagInputs(jobDir: string): Promise<TagInputs> {
  const [transcript, signals, events, shots] = await Promise.all([
    readJson(join(jobDir, 'transcript.json'), TranscriptSchema),
    readJson(join(jobDir, 'signals.json'), SignalsSchema),
    readJson(join(jobDir, 'audio_events.json'), AudioEventsSchema),
    readJson(join(jobDir, 'shots.json'), ShotsSchema),
  ]);
  return { transcript, signals, events, shots };
}

// Everything that shapes a Claude step's prompt, so changing any of it re-runs only that step.
export const promptParams = (templates: readonly string[]) => ({
  prompts: templates.map(promptText),
  tagger: TAGGER_VERSION,
  maxDescription: MAX_DESCRIPTION,
  ...LLM_SETTINGS,
});

// One pass names speakers; the others would only repeat it.
const speakerTemplate = (lens: Lens) => (lens === 'story' ? 'speakers-name' : 'speakers-skip');

export const candidatesFile = (lens: Lens) => `candidates/${lens}.json`;

// A fresh raw-stream log per step run (appended to by each call and repair of that run).
export async function freshLog(jobDir: string, name: string): Promise<string> {
  const path = join(jobDir, 'logs', `${name}.jsonl`);
  await mkdir(join(jobDir, 'logs'), { recursive: true });
  await rm(path, { force: true });
  return path;
}

// One prompt per discovery part: the whole video, or ~2 h parts of a long stream.
async function discoverPrompts(
  jobDir: string,
  lens: Lens,
  lensPrompt: string,
  inputs: TagInputs,
): Promise<string[]> {
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { durationS } = await readJson(join(jobDir, 'probe.json'), SourceInfoSchema);
  const text = tagger(inputs);
  const parts = discoveryParts(inputs.transcript.sentences);
  return parts.map((range, i) =>
    renderPrompt('discover', {
      title: metadata.title,
      channel: metadata.channel ?? 'unknown',
      duration: clock(durationS),
      description: metadata.description.slice(0, MAX_DESCRIPTION) || '(none)',
      lens: lensPrompt,
      speakerTask: promptText(speakerTemplate(lens)),
      part:
        parts.length > 1
          ? `, part ${i + 1} of ${parts.length}: pick moments inside this part only`
          : '',
      firstIndex: range.from,
      lastIndex: range.to,
      transcript: parts.length > 1 ? text.range(range) : text.full(),
    }),
  );
}

// With a style profile, the "shorts" lens looks for what goes viral in the channel's niche.
export function discoverStep(
  lens: Lens,
  ctx: WorkerContext,
  style: StyleProfile | null = null,
): Step {
  const niche = lens === 'shorts' ? style : null;
  const lensTemplate = niche ? 'lens-niche' : `lens-${lens}`;
  const lensPrompt = niche ? nicheLens(niche) : promptText(lensTemplate);
  const templates = ['discover-system', 'discover', lensTemplate, speakerTemplate(lens)];
  return {
    name: `discover-${lens}`,
    version: 1,
    // Only the lens that uses the profile reruns when it changes.
    params: { ...promptParams(templates), ...(niche ? { style: niche } : {}) },
    inputs: ['metadata.json', 'probe.json', ...TAG_INPUT_FILES],
    outputs: [candidatesFile(lens)],
    run: async (jobDir) => {
      const inputs = await loadTagInputs(jobDir);
      const count = inputs.transcript.sentences.length;
      if (!count) {
        throw new Error('The transcript is empty: there is no speech to find moments in');
      }
      const request = {
        schema: discoverSchema(count),
        systemPrompt: promptText('discover-system'),
        logPath: await freshLog(jobDir, `discover-${lens}`),
        ...LLM_SETTINGS,
      };
      const answers: DiscoverOutput[] = [];
      for (const prompt of await discoverPrompts(jobDir, lens, lensPrompt, inputs)) {
        answers.push(await runLlm({ ...request, prompt }, ctx.run));
      }
      const speakers = [
        ...new Map(answers.flatMap((a) => a.speakers).map((s) => [s.id, s])).values(),
      ];
      await mkdir(join(jobDir, 'candidates'), { recursive: true });
      await writeJson(join(jobDir, candidatesFile(lens)), {
        speakers,
        candidates: answers.flatMap((a) => a.candidates),
      });
    },
  };
}

export const mergeStep: Step = {
  name: 'merge',
  version: 1,
  inputs: ['transcript.json', ...LENSES.map(candidatesFile)],
  outputs: ['merged.json'],
  run: async (jobDir) => {
    const transcript = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
    const passes = await Promise.all(
      LENSES.map(async (lens) => {
        const output = await readJson(join(jobDir, candidatesFile(lens)), DiscoverOutputSchema);
        return { lens, candidates: output.candidates };
      }),
    );
    await writeJson(join(jobDir, 'merged.json'), mergeCandidates(transcript, passes));
  },
};
