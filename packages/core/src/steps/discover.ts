// S5 discover (three Claude passes, one lens each) and S6 merge (product-plan §6 S5, S6).
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AudioEventsSchema,
  ChatSchema,
  DEFAULT_SETTINGS,
  type DiscoverOutput,
  DiscoverOutputSchema,
  discoverSchema,
  LENSES,
  type Lens,
  LooksSchema,
  MetadataSchema,
  SignalsSchema,
  type StepModel,
  type StyleProfile,
  TranscriptSchema,
  TwitchClipsSchema,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { chatSpikes } from '../moments/chat-spikes.ts';
import { discoveryParts } from '../moments/chunks.ts';
import type { LiveCut } from '../moments/live-cut.ts';
import { mergeCandidates } from '../moments/merge.ts';
import { clock, TAGGER_VERSION, type TagInputs, tagger } from '../moments/tagged-transcript.ts';
import { nicheLens } from '../style/prompt.ts';
import type { WorkerContext } from '../worker.ts';

// The default model of a Claude step; the app's settings choose one per step (product-plan §7).
export const LLM_SETTINGS: StepModel = DEFAULT_SETTINGS.models.discover;

// Long channel descriptions are mostly links and sponsors.
const MAX_DESCRIPTION = 2000;

// Text, audio, clips and chat (Phase 9, 13, 15): moments are found before any video is downloaded.
export const TAG_INPUT_FILES = [
  'transcript.json',
  'signals.json',
  'audio_events.json',
  'clips.json',
  'chat.json',
];

async function loadTagInputs(jobDir: string): Promise<TagInputs> {
  const [transcript, signals, events, clips, chat] = await Promise.all([
    readJson(join(jobDir, 'transcript.json'), TranscriptSchema),
    readJson(join(jobDir, 'signals.json'), SignalsSchema),
    readJson(join(jobDir, 'audio_events.json'), AudioEventsSchema),
    readJson(join(jobDir, 'clips.json'), TwitchClipsSchema),
    readJson(join(jobDir, 'chat.json'), ChatSchema),
  ]);
  return { transcript, signals, events, clips, chat };
}

// What the look saw (steps/look.ts); a job designed before the look existed has no file.
async function loadLooks(jobDir: string) {
  const path = join(jobDir, 'looks.json');
  return existsSync(path) ? (await readJson(path, LooksSchema)).looks : [];
}

// The tagger with the story pass's speaker names and the looks: how rank, grade and design show the
// transcript.
export async function namedTagger(jobDir: string) {
  const inputs = { ...(await loadTagInputs(jobDir)), looks: await loadLooks(jobDir) };
  const story = await readJson(join(jobDir, candidatesFile('story')), DiscoverOutputSchema);
  const names = new Map(story.speakers.map((s) => [s.id, s.name]));
  return { inputs, names, text: tagger(inputs, names) };
}

// Everything that shapes a Claude step's prompt, so changing any of it re-runs only that step.
export const promptParams = (templates: readonly string[], llm: StepModel = LLM_SETTINGS) => ({
  prompts: templates.map(promptText),
  tagger: TAGGER_VERSION,
  maxDescription: MAX_DESCRIPTION,
  ...llm,
});

// What a live cut's prompts add (prompts/live-cut.md): what the video is, and where chat spiked.
export const liveNote = (live: LiveCut) =>
  renderPrompt('live-cut', {
    channel: live.channel,
    ratio: live.ratio.toFixed(1),
    spike: clock(live.spikeS),
  });
// A live cut's extra templates and step param: a change to either reruns only live cuts' steps.
export const liveTemplates = (live: LiveCut | null) => (live ? ['live-cut'] : []);
export const liveParam = (live: LiveCut | null) => (live ? { live } : {});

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

// The video and its transcript, once per discovery part (the whole video, or ~2 h parts of a long
// stream). They go in the system prompt, which all three passes share: Claude caches it, so the
// second and third pass read the transcript from the cache.
async function discoverContexts(jobDir: string, inputs: TagInputs): Promise<string[]> {
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  // The end of the last sentence: the length is known before the video is (Phase 9).
  const durationS = inputs.transcript.sentences.at(-1)?.end ?? 0;
  const text = tagger(inputs);
  const parts = discoveryParts(inputs.transcript.sentences);
  return parts.map((range, i) =>
    renderPrompt('discover', {
      title: metadata.title,
      channel: metadata.channel ?? 'unknown',
      duration: clock(durationS),
      description: metadata.description.slice(0, MAX_DESCRIPTION) || '(none)',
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

// A pass's own prompt: its lens and speaker task. With a style profile, the "shorts" lens looks for
// what goes viral in the channel's niche.
function passTask(lens: Lens, niche: StyleProfile | null) {
  const lensTemplate = niche ? 'lens-niche' : `lens-${lens}`;
  const task = renderPrompt('discover-task', {
    lens: niche ? nicheLens(niche) : promptText(lensTemplate),
    speakerTask: promptText(speakerTemplate(lens)),
  });
  const templates = ['discover-system', 'discover', 'discover-task', lensTemplate];
  return { task, templates: [...templates, speakerTemplate(lens)] };
}

type DiscoverOptions = { readonly llm?: StepModel; readonly live?: LiveCut | null };

export function discoverStep(
  lens: Lens,
  ctx: WorkerContext,
  style: StyleProfile | null = null,
  options: DiscoverOptions = {},
): Step {
  const { llm = LLM_SETTINGS, live = null } = options;
  const niche = lens === 'shorts' ? style : null;
  const { task, templates } = passTask(lens, niche);
  return {
    name: `discover-${lens}`,
    version: 1,
    // Only the lens that uses the profile reruns when it changes.
    params: {
      ...promptParams([...templates, ...liveTemplates(live)], llm),
      ...(niche ? { style: niche } : {}),
      ...liveParam(live),
    },
    inputs: ['metadata.json', ...TAG_INPUT_FILES],
    outputs: [candidatesFile(lens)],
    run: async (jobDir) => {
      const inputs = await loadTagInputs(jobDir);
      const count = inputs.transcript.sentences.length;
      // Silence has sentences too (Phase 17), so only a file too short for one has none.
      if (!count) {
        throw new Error('The transcript is empty: the video is too short to find moments in');
      }
      const request = {
        schema: discoverSchema(count),
        prompt: task,
        logPath: await freshLog(jobDir, `discover-${lens}`),
        ...llm,
      };
      const answers: DiscoverOutput[] = [];
      // A live cut's note sits between the rules and the video, in every part's system prompt.
      const head = `${promptText('discover-system')}\n\n${live ? `${liveNote(live)}\n\n` : ''}`;
      for (const context of await discoverContexts(jobDir, inputs)) {
        answers.push(await runLlm({ ...request, systemPrompt: head + context }, ctx.run));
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

// `live`: a live cut, whose moments are flagged for a failed check, never dropped.
export const mergeStep = (live: LiveCut | null = null): Step => ({
  name: 'merge',
  // 2: saved slots for clipped moments (Phase 13). 3: and for chat spikes (Phase 15). 4: unclear
  // words flag a moment instead of dropping it.
  version: 4,
  ...(live ? { params: liveParam(live) } : {}),
  inputs: ['transcript.json', 'clips.json', 'chat.json', ...LENSES.map(candidatesFile)],
  outputs: ['merged.json'],
  run: async (jobDir) => {
    const transcript = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
    const clips = await readJson(join(jobDir, 'clips.json'), TwitchClipsSchema);
    const spikes = chatSpikes(await readJson(join(jobDir, 'chat.json'), ChatSchema));
    const passes = await Promise.all(
      LENSES.map(async (lens) => {
        const output = await readJson(join(jobDir, candidatesFile(lens)), DiscoverOutputSchema);
        return { lens, candidates: output.candidates };
      }),
    );
    const merged = mergeCandidates(transcript, passes, { clips, spikes, live });
    await writeJson(join(jobDir, 'merged.json'), merged);
  },
});
