import { z } from 'zod';
import { JobSchema } from './job.ts';
import { GATES, JudgementSchema } from './judge.ts';
import { AlertSchema, ChannelSchema, POST_STATES, PostSchema } from './posting.ts';
import { SetupStateSchema } from './setup.ts';
import { SourceSchema } from './source.ts';

// Contract between the daemon's local HTTP API and its clients (the app, the CLI).

const CheckResultSchema = z.object({
  name: z.string(),
  ok: z.boolean(),
  // Optional checks (GPU, NVENC) only degrade speed; they never block jobs.
  required: z.boolean(),
  detail: z.string(),
});
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const StatusResponseSchema = z.object({ checks: z.array(CheckResultSchema) });
export type StatusResponse = z.infer<typeof StatusResponseSchema>;

// A job clips one video for one saved source (its niche and cam box; it must be allowed).
export const CreateJobRequestSchema = z.object({
  url: z.string().trim().min(1),
  sourceId: z.string().min(1),
});

// A frame of a video, to draw a source's cam box on.
export const FrameRequestSchema = z.object({ url: z.url(), atS: z.number().min(0) });

// Written by the daemon to <data dir>/daemon.json so clients can find and authenticate to it.
export const DaemonInfoSchema = z.object({
  port: z.number().int().positive(),
  token: z.string().min(16),
  pid: z.number().int().positive(),
});
export type DaemonInfo = z.infer<typeof DaemonInfoSchema>;

export const DAEMON_INFO_FILE = 'daemon.json';

// Your decision on a finished Short: approved Shorts are ready to post (Phase 7).
export const DecisionSchema = z.enum(['approved', 'rejected']);
export type Decision = z.infer<typeof DecisionSchema>;

export const DecisionRequestSchema = z.object({ decision: DecisionSchema.nullable() });

// A hook pick in Review (16c): one of the Short's hook options.
export const HookRequestSchema = z.object({ hookText: z.string().min(1).max(50) });

// Trim and nudge in Review (16f): the start or the end, a second earlier (-1) or later (1).
export const TrimEditSchema = z.object({
  edge: z.enum(['start', 'end']),
  by: z.union([z.literal(-1), z.literal(1)]),
});
export type TrimEdit = z.infer<typeof TrimEditSchema>;

// A finished Short as the Clips screen shows it. `folder` is the job's folder under jobs/ (its
// video is shorts/<nn>.mp4 there); the verdict is the safety gate's (null before it ran).
export const ClipSchema = z.object({
  jobId: z.string(),
  folder: z.string(),
  nn: z.string(),
  title: z.string(),
  durationS: z.number(),
  sourceName: z.string().nullable(),
  // Its source's niche: the channel it posts to.
  niche: z.string().nullable(),
  // Where the moment starts in the stream (seconds), and the stream's title, once known.
  momentAtS: z.number().nullable(),
  streamTitle: z.string().nullable(),
  // Its video was deleted to free space (it was already public on YouTube); the thumbnail stays.
  videoDeleted: z.boolean(),
  gate: z.enum(GATES).nullable(),
  failures: JudgementSchema.shape.failures,
  decision: DecisionSchema.nullable(),
  // Its on-screen hook and the options it was picked from (16c); you can pick another.
  hookText: z.string().nullable(),
  hookOptions: z.array(z.string()),
  // Fix & recheck, or a hook pick, is rendering it again.
  healing: z.boolean(),
  // Its post, once scheduled: when it goes public and how far it got.
  post: z.object({ slotAt: z.string(), state: z.enum(POST_STATES) }).nullable(),
  // Temporary (marketing samples): its Google Drive share link, once uploaded.
  driveLink: z.string().nullable(),
  // Its source has posting on (off: Drive-only marketing samples). Allowed doesn't matter here.
  postable: z.boolean(),
});
export type Clip = z.infer<typeof ClipSchema>;

// A JSON request body checked against its schema: the data, or a message saying what is wrong.
export function parseJson<T>(body: string, schema: z.ZodType<T>): { data: T } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { error: 'body is not valid JSON' };
  }
  const parsed = schema.safeParse(json);
  return parsed.success
    ? { data: parsed.data }
    : { error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}

// A running step's progress (fraction null: the step can't tell).
const StepProgressSchema = z.object({
  step: z.string(),
  fraction: z.number().min(0).max(1).nullable(),
  detail: z.string(),
});
export type StepProgress = z.infer<typeof StepProgressSchema>;

// GET /events: a server-sent event per change, for the app's live screens: a job's new state, a
// line of its log, or its running step's progress.
export const DaemonEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('job'), job: JobSchema }),
  z.object({ type: z.literal('log'), jobId: z.string(), line: z.string() }),
  StepProgressSchema.extend({ type: z.literal('progress'), jobId: z.string() }),
  // Channels, posts, alerts, stats, settings or Shorts changed: screens showing them load them again.
  z.object({
    type: z.literal('changed'),
    what: z.enum(['channels', 'posts', 'alerts', 'stats', 'settings', 'clips']),
  }),
  // A new alert, for a desktop notification.
  z.object({ type: z.literal('alert'), alert: AlertSchema }),
  // First-run setup moved on (Phase 12).
  z.object({ type: z.literal('setup'), state: SetupStateSchema }),
]);
export type DaemonEvent = z.infer<typeof DaemonEventSchema>;

// GET /jobs/:id/log: the last lines of a job's log, and its source's length once fetched.
export const JobLogSchema = z.object({
  lines: z.array(z.string()),
  durationS: z.number().nullable(),
  // The stream's title, once its metadata is fetched.
  title: z.string().nullable(),
  // Why a finished job left no Short to review (null otherwise).
  noShorts: z.string().nullable(),
});
export type JobLog = z.infer<typeof JobLogSchema>;

// Response bodies of the daemon's list routes, checked by the app.
export const NichesResponseSchema = z.object({ niches: z.array(z.string()) });
export const SourcesResponseSchema = z.object({ sources: z.array(SourceSchema) });
export const JobsResponseSchema = z.object({ jobs: z.array(JobSchema) });
export const ClipsResponseSchema = z.object({ clips: z.array(ClipSchema) });
export const FrameResponseSchema = z.object({ image: z.string() });
export const FreeResponseSchema = z.object({ freedBytes: z.number() });
// What Settings › Storage can free: the videos of Shorts already public on YouTube, and job folders
// no job uses any more (from old or deleted runs).
const SpaceSchema = z.object({ count: z.number().int(), bytes: z.number() });
export const StorageSchema = z.object({ published: SpaceSchema, leftovers: SpaceSchema });
// Which of the two to free.
export const FreeableSchema = z.enum(['published', 'leftovers']);
export type Freeable = z.infer<typeof FreeableSchema>;
export type Storage = z.infer<typeof StorageSchema>;
export const ChannelsResponseSchema = z.object({ channels: z.array(ChannelSchema) });
export const PostsResponseSchema = z.object({ posts: z.array(PostSchema) });
// Cleared Shorts with no slot yet, per channel niche; and how many "Schedule them" gave a slot.
export const WaitingResponseSchema = z.object({ waiting: z.record(z.string(), z.number().int()) });
export const ScheduledResponseSchema = z.object({ scheduled: z.number().int() });
// One Short's new slot (ISO), or null when its channel has none free in two weeks.
export const SlotResponseSchema = z.object({ slotAt: z.string().nullable() });
export const AlertsResponseSchema = z.object({ alerts: z.array(AlertSchema) });
// The Queue's Live now (15c): focus streams watched (chat counted, recorded) and the ones live but
// not recorded (over Settings › Live clips' limit).
export const LiveNowSchema = z.object({
  watching: z.array(
    z.object({
      // Its source: what the Queue's Stop names.
      id: z.string(),
      name: z.string(),
      title: z.string(),
      url: z.string(),
      viewers: z.number(),
      since: z.string(),
      // Chat messages in the last minute.
      perMin: z.number().int(),
      recording: z.boolean(),
      // Seconds until a spike can count (chat needs a baseline first).
      warmupLeftS: z.number().int(),
      moments: z.number().int(),
      // Of those moments: cut into a live job, and still waiting for the channel's turn.
      cuts: z.number().int(),
      waiting: z.number().int(),
    }),
  ),
  skipped: z.array(z.object({ name: z.string(), viewers: z.number() })),
  // Live streams you stopped: not recorded until you ask, or until the stream ends.
  stopped: z.array(z.object({ id: z.string(), name: z.string(), viewers: z.number() })),
});
export type LiveNow = z.infer<typeof LiveNowSchema>;
// Settings › Narrator (16a): whether Breeze TTS is installed, the candidate voices designed (1–4),
// whether one is picked, and the design run's progress or last error.
export const VoiceStateSchema = z.object({
  installed: z.boolean(),
  candidates: z.array(z.number().int()),
  picked: z.number().int().nullable(),
  designing: z.boolean(),
  error: z.string().nullable(),
});
export type VoiceState = z.infer<typeof VoiceStateSchema>;
