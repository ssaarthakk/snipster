// Which Short goes out when (product-plan §6 S12, Phase 7). Pure: the daemon gathers the finished
// Shorts and the existing posts, this fills each connected channel's free slots for today and
// tomorrow. Rules:
// - postable: the gate cleared it (or you approved it), you didn't reject it, its source has
//   posting on, and its niche's channel is connected. A source turned off (not allowed) gets no
//   new jobs, but the Shorts it already made still post (ADR-0012);
// - never twice, and never a Short overlapping a posted one from the same stream by > 30%;
// - the freshest stream first, at most 2 from one source in a row when another source has one;
//   Shorts past their video's posts cap (gate `extra`) only after every other one;
// - format rotation (16h): a twist or a compilation never follows one of its kind within 16 hours,
//   and each has a daily cap per channel (Settings › Format mix); one that doesn't fit waits for a
//   later slot.
import {
  autoPosts,
  DEFAULT_MIX,
  type Decision,
  type FormatFamily,
  type FormatMix,
  type Gate,
  type PostState,
} from '@snipster/shared';
import { addDays, localDate, localToUtc } from './time.ts';

type Span = { readonly start: number; readonly end: number };

export type Candidate = {
  readonly jobId: string;
  readonly nn: string;
  readonly niche: string;
  readonly sourceId: string | null;
  // The source's "Post to YouTube" switch (off: marketing samples).
  readonly post: boolean;
  readonly gate: Gate | null;
  readonly decision: Decision | null;
  // When the stream happened (ISO); fresher streams go first.
  readonly streamAt: string;
  readonly spans: readonly Span[];
  readonly title: string;
  readonly format: FormatFamily;
  // A cut of a live moment (15d): posted at once, outside the slots.
  readonly live?: boolean;
  // When its stream (or live cut) started, epoch s: spans + this are wall times, so a live Short
  // and the same moment from the night's VOD job count as one.
  readonly startedAt?: number | null;
};

export type Existing = Pick<
  Candidate,
  'jobId' | 'nn' | 'niche' | 'sourceId' | 'spans' | 'format' | 'live' | 'startedAt'
> & {
  readonly slotAt: string;
  readonly state: PostState;
};

export type Planned = Pick<Candidate, 'jobId' | 'nn' | 'niche' | 'title'> & {
  readonly slotAt: string;
};

type PlanInput = {
  readonly candidates: readonly Candidate[];
  readonly existing: readonly Existing[];
  // Local times of day ("19:00"), one post per channel each.
  readonly slots: readonly string[];
  // Niches whose channel can be posted to now.
  readonly channels: ReadonlySet<string>;
  readonly now: Date;
  readonly tz: string;
  // How many days of slots to fill (2 unless posting uploads everything early).
  readonly days?: number;
  readonly mix?: FormatMix;
  // Live Shorts posted at once per channel each day; more wait for a slot like any other.
  readonly livePerDay?: number;
};

const DAYS = 2;
// A slot needs time for the upload and YouTube's processing before it goes public.
export const LEAD_MS = 15 * 60_000;
const MAX_OVERLAP = 0.3;
const MAX_IN_A_ROW = 2;
// Two of a kind further apart than this don't count as in a row: otherwise the channel's last twist
// blocks every empty slot after it, however many days later.
const ROTATION_MS = 16 * 3_600_000;
// A live Short's post: just past the upload lead, so the same poster tick uploads it.
const LIVE_MARGIN_MS = 5 * 60_000;

const length = (spans: readonly Span[]) => spans.reduce((sum, s) => sum + s.end - s.start, 0);
const shared = (a: readonly Span[], b: readonly Span[]) =>
  a.reduce(
    (sum, x) =>
      sum +
      b.reduce((s, y) => s + Math.max(0, Math.min(x.end, y.end) - Math.max(x.start, y.start)), 0),
    0,
  );

type Placed = Pick<Candidate, 'jobId' | 'spans' | 'sourceId' | 'startedAt'>;

const wallSpans = ({ spans, startedAt }: Placed): readonly Span[] =>
  spans.map((s) => ({ start: s.start + (startedAt ?? 0), end: s.end + (startedAt ?? 0) }));

// The same stream: one job, or (live cut vs VOD) one source with both start times known.
function overlaps(a: Placed, b: Placed) {
  const shortest = Math.min(length(a.spans), length(b.spans));
  if (shortest <= 0) {
    return false;
  }
  if (a.jobId === b.jobId) {
    return shared(a.spans, b.spans) / shortest > MAX_OVERLAP;
  }
  const timed = a.startedAt && b.startedAt && a.sourceId && a.sourceId === b.sourceId;
  return Boolean(timed) && shared(wallSpans(a), wallSpans(b)) / shortest > MAX_OVERLAP;
}

const postable = (c: Candidate, input: Pick<PlanInput, 'channels'>) =>
  c.post &&
  input.channels.has(c.niche) &&
  c.decision !== 'rejected' &&
  (c.decision === 'approved' || autoPosts(c.gate));

type SlotInput = Pick<PlanInput, 'slots' | 'now' | 'tz' | 'days'>;

// The next days' slots that are still far enough ahead, in time order (ISO, UTC).
function upcomingSlots({ slots, now, tz, days = DAYS }: SlotInput): string[] {
  const today = localDate(now, tz);
  return Array.from({ length: days }, (_, i) => addDays(today, i))
    .flatMap((day) => slots.map((time) => localToUtc(day, time, tz)))
    .filter((at) => at.getTime() >= now.getTime() + LEAD_MS)
    .sort((a, b) => a.getTime() - b.getTime())
    .map((at) => at.toISOString());
}

// One channel's turn at a slot: its active posts, and the day each slot falls on locally.
type Turn = {
  readonly placed: readonly Existing[];
  readonly slotAt: string;
  readonly day: (slotAt: string) => string;
  readonly mix: FormatMix;
};

// `around`: the channel's posts right before and right after the slot (a freed slot can sit
// between two posts).
function formatFits(c: Candidate, turn: Turn, around: readonly (Existing | undefined)[]): boolean {
  if (c.format === 'single') {
    return true;
  }
  const cap = c.format === 'twist' ? turn.mix.twists : turn.mix.compilations;
  const day = turn.day(turn.slotAt);
  const today = turn.placed.filter((p) => p.format === c.format && turn.day(p.slotAt) === day);
  const near = (p: Existing) =>
    Math.abs(Date.parse(p.slotAt) - Date.parse(turn.slotAt)) < ROTATION_MS;
  return around.every((p) => !p || p.format !== c.format || !near(p)) && today.length < cap;
}

// The first candidate whose format fits and that isn't a third in a row from the same source; a
// fitting one from that source if all are.
function pick(queue: readonly Candidate[], turn: Turn): Candidate | undefined {
  const sorted = [...turn.placed].sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  const before = sorted.filter((p) => p.slotAt < turn.slotAt);
  const after = sorted.find((p) => p.slotAt > turn.slotAt);
  const fits = queue.filter((c) => formatFits(c, turn, [before.at(-1), after]));
  const last = before.slice(-MAX_IN_A_ROW).map((p) => p.sourceId);
  const third = (c: Candidate) =>
    last.length === MAX_IN_A_ROW && last.every((s) => s === c.sourceId);
  return fits.find((c) => !third(c)) ?? fits[0];
}

const isActive = (p: Existing) => p.state !== 'cancelled' && p.state !== 'failed';

// A niche's upcoming slots no post holds: where a post whose slot passed before its upload goes
// (spaced from now, never all at once).
export function freeSlots(
  input: SlotInput & { readonly existing: readonly Existing[]; readonly niche: string },
): string[] {
  const taken = new Set(
    input.existing.filter((p) => isActive(p) && p.niche === input.niche).map((p) => p.slotAt),
  );
  return upcomingSlots(input).filter((slot) => !taken.has(slot));
}

type QueueInput = Pick<PlanInput, 'candidates' | 'existing' | 'channels'>;

// Postable Shorts that never had a post, in the order they get slots.
const queueOf = (input: QueueInput) =>
  input.candidates
    .filter((c) => postable(c, input))
    .filter((c) => !input.existing.some((p) => p.jobId === c.jobId && p.nn === c.nn))
    .sort(
      (a, b) =>
        Number(a.gate === 'extra') - Number(b.gate === 'extra') ||
        b.streamAt.localeCompare(a.streamAt) ||
        a.nn.localeCompare(b.nn),
    );

// Shorts that would get a slot if one were free (Posts › "waiting for a slot"). One that repeats a
// posted Short never gets one, so it doesn't wait.
export function waitingShorts(input: QueueInput): Candidate[] {
  const active = input.existing.filter(isActive);
  return queueOf(input).filter((c) => !active.some((p) => overlaps(c, p)));
}

type Day = (at: string) => string;

// Cleared live Shorts go out now, up to the day's cap per channel; the rest wait for slots.
function planLive(input: PlanInput, queue: readonly Candidate[], placed: Existing[], day: Day) {
  const slotAt = new Date(input.now.getTime() + LEAD_MS + LIVE_MARGIN_MS).toISOString();
  const planned: Planned[] = [];
  for (const c of queue.filter((q) => q.live && input.channels.has(q.niche))) {
    const today = placed.filter(
      (p) => p.live && p.niche === c.niche && day(p.slotAt) === day(slotAt),
    );
    if (today.length >= (input.livePerDay ?? 0) || placed.some((p) => overlaps(c, p))) {
      continue;
    }
    placed.push({ ...c, slotAt, state: 'scheduled' });
    planned.push({ jobId: c.jobId, nn: c.nn, niche: c.niche, title: c.title, slotAt });
  }
  return planned;
}

export function planPosts(input: PlanInput): Planned[] {
  const placed: Existing[] = input.existing.filter(isActive);
  const day = (slotAt: string) => {
    const { y, m, d } = localDate(new Date(slotAt), input.tz);
    return `${y}-${m}-${d}`;
  };
  const planned = planLive(input, queueOf(input), placed, day);
  const queue = queueOf(input).filter(
    (c) => !planned.some((p) => p.jobId === c.jobId && p.nn === c.nn),
  );
  for (const slotAt of upcomingSlots(input)) {
    for (const niche of input.channels) {
      if (placed.some((p) => p.niche === niche && p.slotAt === slotAt)) {
        continue;
      }
      const open = queue.filter((c) => c.niche === niche && !placed.some((p) => overlaps(c, p)));
      const mine = placed.filter((p) => p.niche === niche);
      const chosen = pick(open, { placed: mine, slotAt, day, mix: input.mix ?? DEFAULT_MIX });
      if (chosen) {
        placed.push({ ...chosen, slotAt, state: 'scheduled' });
        planned.push({ jobId: chosen.jobId, nn: chosen.nn, niche, title: chosen.title, slotAt });
      }
    }
  }
  return planned;
}
