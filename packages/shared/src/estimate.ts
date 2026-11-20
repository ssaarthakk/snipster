// How long a job has left (the Queue screen). Each step's usual cost on this PC, measured from the
// eval jobs' manifest times (2026-09, 1–4.4 h sources): seconds per hour of source, plus fixed
// seconds (Claude calls, renders). The order is a link's pipeline run order (checked in core).
import type { StepProgress } from './api.ts';
import type { StepState } from './job.ts';
import { LENSES } from './moments.ts';

type StepCost = { readonly step: string; readonly perHourS: number; readonly fixedS: number };

const cost = (step: string, perHourS: number, fixedS = 0): StepCost => ({ step, perHourS, fixedS });

export const STEP_COSTS: readonly StepCost[] = [
  // A link's job (Phase 9): the audio first, the video only around the designed Shorts. The
  // downloads depend on the network; they show their own progress.
  cost('fetch-audio', 0),
  cost('audio', 40),
  cost('transcribe', 150),
  cost('diarize', 300),
  cost('transcript', 0, 1),
  cost('audio-events', 120),
  cost('clips', 0, 2),
  // Chat replay (Phase 15): YouTube ~45 s per hour (yt-dlp); Kick up to ~11 min per hour of a busy
  // chat (one call per 10 s, ~1.6 s each); Twitch up to ~3 min (one per 10 s, ~0.5 s each).
  cost('chat', 300),
  cost('signals', 10),
  cost('metadata', 0, 5),
  ...LENSES.map((lens) => cost(`discover-${lens}`, 20, 60)),
  cost('merge', 0, 1),
  // Phase 17: up to 8 Claude calls with images on a local file or live cut; none for a link yet.
  cost('look', 0, 120),
  cost('rank', 0, 100),
  cost('grade', 0, 60),
  cost('design', 0, 100),
  // Breeze TTS (16a): ~46 s of work per second of speech; ~15 lines of ~2.5 s per job.
  cost('narrate', 0, 1800),
  // 16b: copies and measures a track or two; makes the numpy loops once per PC.
  cost('music', 0, 5),
  cost('fetch-video', 0, 600),
  // On the downloaded sections only: about 25 min of video, whatever the stream's length.
  cost('shots', 0, 150),
  cost('faces', 0, 150),
  cost('speakers', 0, 1),
  cost('render', 0, 90),
  cost('review', 0, 600),
  cost('judge', 0, 150),
];

export function stepCostS(step: string, durationS: number): number {
  const known = STEP_COSTS.find((c) => c.step === step);
  return known ? known.fixedS + (known.perHourS * durationS) / 3600 : 0;
}

// Seconds left for the steps not done yet; null until the source's duration is known.
export function timeLeftS({
  stepStates,
  durationS,
  live,
  now,
}: {
  readonly stepStates: Readonly<Record<string, StepState>>;
  readonly durationS: number | null;
  readonly live: StepProgress | null;
  readonly now: number;
}): number | null {
  if (durationS === null) {
    return null;
  }
  let left = 0;
  for (const { step } of STEP_COSTS) {
    const state = stepStates[step];
    const full = stepCostS(step, durationS);
    if (state?.status === 'done') {
      continue;
    }
    if (state?.status !== 'running') {
      left += full;
    } else if (live?.step === step && live.fraction !== null) {
      left += full * (1 - live.fraction);
    } else {
      left += Math.max(full - (now - Date.parse(state.updatedAt)) / 1000, 0);
    }
  }
  return left;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) {
    return 'under a minute';
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) {
    return `${rest} min`;
  }
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
