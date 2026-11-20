// S6: merge the candidates of the three discovery passes, filter them, keep the best
// (product-plan §6 S6). Pure: sentence ranges in, time spans and consensus scores out.
import type {
  Candidate,
  Lens,
  Merged,
  MergedCandidate,
  SentenceRange,
  Span,
  Transcript,
  TwitchClips,
} from '@snipster/shared';
import { type ChatSpike, spikeSpan } from './chat-spikes.ts';
import { type LiveCut, spikeCandidate } from './live-cut.ts';
import { hotClips } from './tagged-transcript.ts';

// Speech span before S8 tightens it (filler and pause cuts shorten a clip by 10–20%).
const MIN_SPAN_S = 15;
const MAX_SPAN_S = 90;
const MAX_LOW_CONFIDENCE = 1 / 3;
const SAME_MOMENT = 0.5;
const CONSENSUS_BONUS = 10;
const KEEP = 16;
// A third of KEEP (as in openshorts) goes to the moments chat clipped most, then to the ones chat
// spiked on (Phase 15), so a low score can't drop them before the tournament sees them.
const CLIPPED_SLOTS = 5;

type Pass = { readonly lens: Lens; readonly candidates: readonly Candidate[] };

type Ranked = Omit<MergedCandidate, 'id'>;

type Check = 'context' | 'length' | 'unclear' | 'unpicked';

// What Review shows for a moment kept despite a failed check (its Short is held, not dropped).
const FLAGS: Record<Check, string> = {
  context: 'It may need context from earlier in the stream.',
  length: `Its speech runs under ${MIN_SPAN_S} s or over ${MAX_SPAN_S} s.`,
  unclear: 'Over a third of its words are unclear in the transcript (noisy audio).',
  unpicked: 'Claude picked no moment in this cut: this is the stretch chat reacted to.',
};
// A VOD drops a moment for these: it has plenty more. `unclear` only flags, since game audio scores
// low on any stream with music. A live cut is two minutes around one spike, so it keeps them all.
const VOD_DROPS: readonly Check[] = ['context', 'length'];

type Found = {
  readonly lens: Lens;
  readonly candidate: Candidate;
  readonly spans: Span[];
  readonly failed: readonly Check[];
};

function sentenceAt(transcript: Transcript, index: number) {
  const sentence = transcript.sentences[index];
  if (!sentence) {
    throw new Error(`Sentence ${index} is not in the transcript`);
  }
  return sentence;
}

export const spansOf = (transcript: Transcript, ranges: readonly SentenceRange[]): Span[] =>
  ranges.map((r) => ({
    start: sentenceAt(transcript, r.from).start,
    end: sentenceAt(transcript, r.to).end,
  }));

export const startOf = (spans: readonly Span[]) => spans[0]?.start ?? 0;

export const duration = (spans: readonly Span[]) =>
  spans.reduce((sum, span) => sum + span.end - span.start, 0);

export const overlap = (a: readonly Span[], b: readonly Span[]) =>
  a.reduce(
    (sum, x) =>
      sum +
      b.reduce((s, y) => s + Math.max(0, Math.min(x.end, y.end) - Math.max(x.start, y.start)), 0),
    0,
  );

function lowConfidenceShare(transcript: Transcript, ranges: readonly SentenceRange[]): number {
  const sentences = ranges
    .flatMap((r) => transcript.sentences.slice(r.from, r.to + 1))
    .filter((s) => !s.silent);
  const words = (s: (typeof sentences)[number]) => s.lastWord - s.firstWord + 1;
  const total = sentences.reduce((sum, s) => sum + words(s), 0);
  const low = sentences.filter((s) => s.lowConfidence).reduce((sum, s) => sum + words(s), 0);
  return total ? low / total : 0;
}

function failedChecks(transcript: Transcript, candidate: Candidate, spans: Span[]): Check[] {
  const length = duration(spans);
  const unclear = lowConfidenceShare(transcript, candidate.ranges) > MAX_LOW_CONFIDENCE;
  return [
    ...(candidate.needsContext ? (['context'] as const) : []),
    ...(length < MIN_SPAN_S || length > MAX_SPAN_S ? (['length'] as const) : []),
    ...(unclear ? (['unclear'] as const) : []),
  ];
}

const sameMoment = (a: Found, b: Found) =>
  overlap(a.spans, b.spans) / Math.min(duration(a.spans), duration(b.spans)) > SAME_MOMENT;

// Greedy, clean ones then best score first: each candidate joins the first cluster whose best
// member it overlaps, so a moment found both clean and flagged is kept as the clean one.
function cluster(found: readonly Found[]): Found[][] {
  const sorted = [...found].sort(
    (a, b) =>
      Math.sign(a.failed.length) - Math.sign(b.failed.length) ||
      b.candidate.score - a.candidate.score ||
      startOf(a.spans) - startOf(b.spans),
  );
  const clusters: Found[][] = [];
  for (const item of sorted) {
    const home = clusters.find((members) => members[0] && sameMoment(members[0], item));
    if (home) {
      home.push(item);
    } else {
      clusters.push([item]);
    }
  }
  return clusters;
}

function toMerged(members: readonly Found[]): Ranked {
  const [best] = members;
  if (!best) {
    throw new Error('Empty cluster');
  }
  const lenses = [...new Set(members.map((m) => m.lens))];
  return {
    ranges: best.candidate.ranges,
    spans: best.spans,
    durationS: Math.round(duration(best.spans) * 10) / 10,
    score: best.candidate.score + CONSENSUS_BONUS * (lenses.length - 1),
    lenses,
    hook: best.candidate.hook,
    payoff: best.candidate.payoff,
    reasons: members.map((m) => `${m.lens}: ${m.candidate.why}`),
    ...(best.failed.length ? { flags: best.failed.map((check) => FLAGS[check]) } : {}),
  };
}

const byScore = (a: Ranked, b: Ranked) => b.score - a.score || startOf(a.spans) - startOf(b.spans);
const flagged = (m: Ranked) => (m.flags?.length ? 1 : 0);

// The CLIPPED_SLOTS moments with the most hot-clip views first, then the strongest chat spikes, then
// the best scores, the unflagged ones first.
function keep(
  merged: readonly Ranked[],
  clips: TwitchClips,
  spikes: readonly ChatSpike[],
): Ranked[] {
  const hot = hotClips(clips);
  const views = (m: Ranked) =>
    hot
      .filter((c) => overlap(m.spans, [{ start: c.offsetS, end: c.offsetS + c.durationS }]) > 0)
      .reduce((sum, c) => sum + c.views, 0);
  const clipped = merged
    .filter((m) => views(m) > 0)
    .sort((a, b) => views(b) - views(a) || byScore(a, b))
    .slice(0, CLIPPED_SLOTS);
  // The strongest chat spike just after a moment; 0 for none.
  const ratio = (m: Ranked) =>
    Math.max(0, ...spikes.filter((s) => overlap(m.spans, [spikeSpan(s)]) > 0).map((s) => s.ratio));
  const chatted = merged
    .filter((m) => !clipped.includes(m) && ratio(m) > 0)
    .sort((a, b) => ratio(b) - ratio(a) || byScore(a, b))
    .slice(0, CLIPPED_SLOTS - clipped.length);
  const slotted = [...clipped, ...chatted];
  const rest = merged
    .filter((m) => !slotted.includes(m))
    .sort((a, b) => flagged(a) - flagged(b) || byScore(a, b));
  return [...slotted, ...rest].slice(0, KEEP);
}

function foundIn(transcript: Transcript, lens: Lens, candidate: Candidate): Found {
  const spans = spansOf(transcript, candidate.ranges);
  return { lens, candidate, spans, failed: failedChecks(transcript, candidate, spans) };
}

// Claude picked nothing in a live cut: the stretch chat reacted to is its moment, flagged as such.
const unpicked = (transcript: Transcript, live: LiveCut): Found[] =>
  spikeCandidate(transcript, live).map((candidate) => {
    const found = foundIn(transcript, 'shorts', candidate);
    return { ...found, failed: [...found.failed, 'unpicked'] };
  });

type MergeSignals = {
  readonly clips?: TwitchClips;
  readonly spikes?: readonly ChatSpike[];
  // A live cut: no moment is dropped for a failed check, only flagged, and with none found the
  // stretch around its chat spike is the moment.
  readonly live?: LiveCut | null;
};

export function mergeCandidates(
  transcript: Transcript,
  passes: readonly Pass[],
  { clips = [], spikes = [], live = null }: MergeSignals = {},
): Merged {
  const all = passes.flatMap((pass) =>
    pass.candidates.map((c) => foundIn(transcript, pass.lens, c)),
  );
  // Counted under the first check that drops it, as the Queue's "none passed the checks" reads.
  const drops = all.map((item) =>
    live ? null : (item.failed.find((check) => VOD_DROPS.includes(check)) ?? null),
  );
  const kept = all.filter((_, i) => drops[i] === null);
  const found = live && !all.length ? unpicked(transcript, live) : kept;
  const dropped = (reason: Check) => drops.filter((d) => d === reason).length;
  const best = keep(cluster(found).map(toMerged), clips, spikes).sort(
    (a, b) => startOf(a.spans) - startOf(b.spans),
  );
  return {
    candidates: best.map((c, i) => ({ id: `c${String(i + 1).padStart(2, '0')}`, ...c })),
    checks: {
      found: all.length,
      context: dropped('context'),
      length: dropped('length'),
      unclear: dropped('unclear'),
    },
  };
}
