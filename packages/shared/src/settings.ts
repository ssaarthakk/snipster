import { z } from 'zod';

// Settings you change in the app (product-plan §12). Stored by the daemon; every job reads them.

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const StepModelSchema = z.object({ model: z.string().trim().min(1), effort: z.enum(EFFORTS) });
export type StepModel = z.infer<typeof StepModelSchema>;

// A local time of day, "HH:MM".
export const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

// Phase 7. Each slot is one post per channel per day, at that local time.
const PostingSchema = z.object({
  slots: z.array(TimeOfDaySchema).max(6),
  // The kill switch: Shorts are still made, nothing is uploaded.
  paused: z.boolean(),
  // Normally Shorts are planned two days ahead and uploaded a day before their slot. On: every
  // approved or cleared Short gets its slot (up to two weeks out) and is uploaded at once, private
  // until its slot, so nothing waits on this PC. Once uploaded, it's cancelled in Studio only.
  uploadEarly: z.boolean().default(false),
});
// Streams of this game are clipped before any other (Phase 13: a big launch). Empty: off.
const FocusGameSchema = z.object({
  // The Twitch category name, as `games?name=` knows it.
  twitchName: z.string().trim(),
  // A title with one of these is focus too (the only test for YouTube sources). The form sends
  // them as typed, split on commas, so blanks are dropped here.
  titleWords: z.array(z.string().trim()).transform((words) => words.filter(Boolean)),
  // On: streams of other games are not clipped at all (a one-game channel). Ignored while no game is set.
  only: z.boolean().default(false),
});
export type FocusGame = z.infer<typeof FocusGameSchema>;
const NO_FOCUS: FocusGame = { twitchName: '', titleWords: [], only: false };

// What a Short is to the posting rotation (16h): a single moment, a twist (a reveal or a guess,
// 16d) or a compilation (16e).
export type FormatFamily = 'single' | 'twist' | 'compilation';

// Format mix (16h): at most this many twists and compilations post per channel each day; singles
// fill the other slots. 0 compilations also stops making them.
const FormatMixSchema = z.object({
  twists: z.number().int().min(0).max(3),
  compilations: z.number().int().min(0).max(2),
});
export type FormatMix = z.infer<typeof FormatMixSchema>;
export const DEFAULT_MIX: FormatMix = { twists: 1, compilations: 1 };

// New videos from allowed sources become jobs; those run only in the nightly window (a job you
// start yourself runs at once).
const AutonomySchema = z.object({
  enabled: z.boolean(),
  windowStart: TimeOfDaySchema,
  windowEnd: TimeOfDaySchema,
  // How often sources are checked for new streams. VODs only matter overnight, so a few hours is
  // plenty; a default fills in settings saved before this existed.
  checkEveryHours: z.number().int().min(1).max(24).default(6),
  // Found streams clipped per night at most for each channel (niche), so every channel gets new
  // Shorts (about 2 h each on this PC); the newest of each creator go first.
  jobsPerNight: z.number().int().min(1).max(10).default(3),
  focusGame: FocusGameSchema.default(NO_FOCUS),
  formatMix: FormatMixSchema.default(DEFAULT_MIX),
});
const DEFAULT_POSTING = { slots: ['12:00', '19:00'], paused: false, uploadEarly: false };
const DEFAULT_AUTONOMY = {
  enabled: false,
  windowStart: '00:00',
  windowEnd: '08:00',
  checkEveryHours: 6,
  jobsPerNight: 3,
  focusGame: NO_FOCUS,
  formatMix: DEFAULT_MIX,
};

// 15c/15d: focus streams that are live are recorded and their chat watched; a chat spike is cut,
// rendered and posted at once (outside the slots) once the PC has been idle a few minutes.
const LiveSchema = z.object({
  enabled: z.boolean(),
  idleMinutes: z.number().int().min(0).max(60),
  perDay: z.number().int().min(0).max(10),
  // How many times faster than usual chat must run to be a moment (launch-day tuning knob).
  ratio: z.number().min(1.5).max(10),
  // Streams recorded at once, biggest audience first: each takes about 6 Mbps at 1080p60.
  record: z.number().int().min(1).max(8).default(2),
  // Off: while a focus stream is live, discovery and found streams wait (the PC and the network go
  // to live clips).
  runFound: z.boolean().default(false),
});
export type LiveSettings = z.infer<typeof LiveSchema>;
const DEFAULT_LIVE: LiveSettings = {
  enabled: true,
  idleMinutes: 5,
  perDay: 3,
  ratio: 3,
  record: 2,
  runFound: false,
};

export const SettingsSchema = z.object({
  // Model and effort of each Claude step.
  models: z.object({
    discover: StepModelSchema,
    rank: StepModelSchema,
    design: StepModelSchema,
    review: StepModelSchema,
    judge: StepModelSchema,
  }),
  // At most this many Shorts per video: the top-ranked moments graded strong (steps/grade.ts).
  shortsPerVideo: z.number().int().min(1).max(12),
  // Shorts the safety gate posts per video; the rest wait on hold.
  postsPerVideo: z.number().int().min(0).max(12),
  // Defaults fill in settings saved before Phase 7.
  posting: PostingSchema.default(DEFAULT_POSTING),
  autonomy: AutonomySchema.default(DEFAULT_AUTONOMY),
  // The daemon starts when you sign in to Windows, so posting, source checks and overnight
  // clipping go on after a restart without opening the app.
  startAtLogin: z.boolean().default(false),
  // The Queue's Pause: no job runs; the running one goes back in the queue and resumes from its
  // cached steps once clipping is resumed.
  clippingPaused: z.boolean().default(false),
  // Phase 16a: a narrator over each Short, in the voice picked in Settings (none picked: off).
  narration: z.object({ enabled: z.boolean() }).default({ enabled: true }),
  live: LiveSchema.default(DEFAULT_LIVE),
});
export type Settings = z.infer<typeof SettingsSchema>;
export type ClaudeStep = keyof Settings['models'];

const OPUS: StepModel = { model: 'opus', effort: 'high' };

export const DEFAULT_SETTINGS: Settings = {
  models: { discover: OPUS, rank: OPUS, design: OPUS, review: OPUS, judge: OPUS },
  shortsPerVideo: 6,
  postsPerVideo: 4,
  posting: DEFAULT_POSTING,
  autonomy: DEFAULT_AUTONOMY,
  startAtLogin: false,
  clippingPaused: false,
  narration: { enabled: true },
  live: DEFAULT_LIVE,
};
