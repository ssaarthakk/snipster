// Animated punch-in on an action Short's beats (13j, ported from openshorts' punch_in.py). Pure. The
// beats are its game sounds, else its loudest sentences; code places them, not Claude (ADR-0004).
import {
  type AudioEvents,
  GAME_EVENTS,
  type Piece,
  pieceS,
  type RenderEdl,
} from '@snipster/shared';
import { median } from '../analysis/mean.ts';

// Fast in, hold, slow out: reads as intent, not drift. 1.12 stays short of cropping a head.
export const PUNCH = { zoom: 1.12, riseS: 0.25, holdS: 1.3, fallS: 0.55 } as const;
const SPAN_S = PUNCH.riseS + PUNCH.holdS + PUNCH.fallS;
// openshorts swept these over 20 clips: about 3 pushes a minute, never a twitch.
const MIN_GAP_S = 18;
const PROMINENCE = 0.6;

// A transcript sentence and its mean loudness (signals.json).
export type LoudSentence = {
  readonly start: number;
  readonly end: number;
  readonly lufs: number | null;
};
type Sources = { readonly events: AudioEvents['events']; readonly loud: readonly LoudSentence[] };
type Candidate = { readonly start: number; readonly end: number; readonly strength: number };

function pieceStarts(pieces: readonly Piece[]): number[] {
  let offset = 0;
  return pieces.map((p) => {
    const start = offset;
    offset += pieceS(p);
    return start;
  });
}

// Short time where a source span first shows on a game panel (the hook plays first, out of source
// order). A beat elsewhere would never show, yet keep a real one out.
function outputTime(pieces: readonly Piece[], starts: readonly number[], c: Candidate) {
  // A reveal's tease plays the payoff blurred first: the punch-in waits for it to show clear.
  const i = pieces.findIndex(
    (p) => !p.blur && p.layout === 'stream' && c.start < p.srcEnd && c.end > p.srcStart,
  );
  const p = pieces[i];
  return p ? (starts[i] ?? 0) + Math.max(c.start, p.srcStart) - p.srcStart : null;
}

type Timed = { readonly t: number; readonly strength: number };

// Sentences that leap above the Short's own median loudness by most of the gap to its peak.
function loudest(inside: readonly Timed[]): Timed[] {
  const baseline = median(inside.map((s) => s.strength));
  const peak = Math.max(...inside.map((s) => s.strength));
  const threshold = baseline + PROMINENCE * (peak - baseline);
  return peak > baseline ? inside.filter((s) => s.strength >= threshold) : [];
}

// Beats in Short time, strongest first, each at least MIN_GAP_S from those already kept.
function pickBeats(pieces: readonly Piece[], starts: readonly number[], sources: Sources) {
  const timed = (cs: readonly Candidate[]) =>
    cs.flatMap((c) => {
      const t = outputTime(pieces, starts, c);
      return t === null ? [] : [{ t, strength: c.strength }];
    });
  const sounds = timed(
    sources.events
      .filter((e) => GAME_EVENTS.includes(e.label))
      .map((e) => ({ ...e, strength: e.confidence })),
  );
  const measured = sources.loud.flatMap((s) =>
    s.lufs === null ? [] : [{ ...s, strength: s.lufs }],
  );
  const candidates = sounds.length ? sounds : loudest(timed(measured));
  const beats: number[] = [];
  for (const { t } of candidates.toSorted((a, b) => b.strength - a.strength)) {
    if (beats.every((b) => Math.abs(b - t) >= MIN_GAP_S)) {
      beats.push(t);
    }
  }
  return beats;
}

// Each game panel gets the beats whose push overlaps it, in its own time.
export function punchIns(edl: RenderEdl, sources: Sources): RenderEdl {
  const starts = pieceStarts(edl.pieces);
  const beats = pickBeats(edl.pieces, starts, sources);
  const pieces = edl.pieces.map((p, i) => {
    const local = beats
      .map((b) => Math.round((b - (starts[i] ?? 0)) * 1000) / 1000)
      .filter((t) => t > -SPAN_S && t < p.srcEnd - p.srcStart);
    return p.layout === 'stream' && local.length ? { ...p, punch: local } : p;
  });
  return { ...edl, pieces };
}
