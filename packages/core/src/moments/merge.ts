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

type Found = { readonly lens: Lens; readonly candidate: Candidate; readonly spans: Span[] };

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
  const sentences = ranges.flatMap((r) => transcript.sentences.slice(r.from, r.to + 1));
  const words = (s: (typeof sentences)[number]) => s.lastWord - s.firstWord + 1;
  const total = sentences.reduce((sum, s) => sum + words(s), 0);
  const low = sentences.filter((s) => s.lowConfidence).reduce((sum, s) => sum + words(s), 0);
  return total ? low / total : 0;
}

type Drop = 'context' | 'length' | 'unclear';

function dropReason(transcript: Transcript, found: Found): Drop | null {
  const length = duration(found.spans);
  if (found.candidate.needsContext) {
    return 'context';
  }
  if (length < MIN_SPAN_S || length > MAX_SPAN_S) {
    return 'length';
  }
  if (lowConfidenceShare(transcript, found.candidate.ranges) > MAX_LOW_CONFIDENCE) {
    return 'unclear';
  }
  return null;
}

const sameMoment = (a: Found, b: Found) =>
  overlap(a.spans, b.spans) / Math.min(duration(a.spans), duration(b.spans)) > SAME_MOMENT;

// Greedy, best score first: each candidate joins the first cluster whose best member it overlaps.
function cluster(found: readonly Found[]): Found[][] {
  const sorted = [...found].sort(
    (a, b) => b.candidate.score - a.candidate.score || startOf(a.spans) - startOf(b.spans),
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
  };
}

const byScore = (a: Ranked, b: Ranked) => b.score - a.score || startOf(a.spans) - startOf(b.spans);

// The CLIPPED_SLOTS moments with the most hot-clip views first, then the strongest chat spikes, then
// the best scores.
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
  const rest = merged.filter((m) => !slotted.includes(m)).sort(byScore);
  return [...slotted, ...rest].slice(0, KEEP);
}

export function mergeCandidates(
  transcript: Transcript,
  passes: readonly Pass[],
  clips: TwitchClips = [],
  spikes: readonly ChatSpike[] = [],
): Merged {
  const all = passes.flatMap((pass) =>
    pass.candidates.map((candidate) => ({
      lens: pass.lens,
      candidate,
      spans: spansOf(transcript, candidate.ranges),
    })),
  );
  const drops = all.map((item) => dropReason(transcript, item));
  const found = all.filter((_, i) => drops[i] === null);
  const dropped = (reason: Drop) => drops.filter((d) => d === reason).length;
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
