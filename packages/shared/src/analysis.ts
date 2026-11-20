import { z } from 'zod';

// Analysis files in the job folder (product-plan §4 Data). Times are source seconds.

export const SourceInfoSchema = z.object({
  durationS: z.number(),
  width: z.number().int(),
  height: z.number().int(),
  fps: z.number(),
  reencoded: z.boolean(),
});
export type SourceInfo = z.infer<typeof SourceInfoSchema>;

// A 60 fps (or 50 fps) game stream keeps its smooth motion; anything slower is rendered at 30.
export const outputFps = (sourceFps: number) => (sourceFps >= 50 ? 60 : 30);

export const AudioInfoSchema = z.object({
  noiseFloorDb: z.number(),
  denoised: z.boolean(),
});
export type AudioInfo = z.infer<typeof AudioInfoSchema>;

export const ShotsSchema = z.object({
  shots: z.array(z.object({ index: z.number().int(), start: z.number(), end: z.number() })),
});
export type Shots = z.infer<typeof ShotsSchema>;

// Written by snipster-worker faces. Boxes are normalized to 0..1 of the frame.
const FaceSampleSchema = z.object({
  t: z.number(),
  box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  jawOpen: z.number(),
  smile: z.number(),
  surprise: z.number(),
});

// Written by snipster-worker camfind for one Short: faces found on the frame's edge tiles at full
// resolution, where a facecam sits (too small for the whole-frame faces pass). Two samples a
// second inside each source span; a sample with no face has no boxes.
export const CamScanSchema = z.object({
  spans: z.array(z.object({ start: z.number(), end: z.number() })),
  samples: z.array(z.object({ t: z.number(), boxes: z.array(FaceSampleSchema.shape.box) })),
});
export type CamScan = z.infer<typeof CamScanSchema>;

const FaceTrackSchema = z.object({
  id: z.string(),
  shot: z.number().int(),
  samples: z.array(FaceSampleSchema),
});
export type FaceTrack = z.infer<typeof FaceTrackSchema>;

export const FacesSchema = z.object({ fps: z.number(), tracks: z.array(FaceTrackSchema) });
export type Faces = z.infer<typeof FacesSchema>;

// Which diarized speaker each face track shows; null when the evidence is too weak.
export const SpeakerMapSchema = z.object({
  tracks: z.array(
    z.object({
      trackId: z.string(),
      shot: z.number().int(),
      speaker: z.string().nullable(),
      confidence: z.number(),
    }),
  ),
});
export type SpeakerMap = z.infer<typeof SpeakerMapSchema>;

// Written by snipster-worker audio-events: one row of label scores per window.
export const AudioScoresSchema = z.object({
  hopS: z.number().positive(),
  windowS: z.number().positive(),
  labels: z.array(z.string()),
  scores: z.array(z.array(z.number())),
});
export type AudioScores = z.infer<typeof AudioScoresSchema>;

export const AudioEventsSchema = z.object({
  events: z.array(
    z.object({ label: z.string(), start: z.number(), end: z.number(), confidence: z.number() }),
  ),
});
export type AudioEvents = z.infer<typeof AudioEventsSchema>;

// Game sounds that cause the streamer's reaction (Phase 13). One this close before speech belongs
// to it: the tagger puts it on the next sentence, and the cut starts on it.
export const GAME_EVENTS: readonly string[] = ['explosion', 'crash', 'siren'];
export const GAME_EVENT_LEAD_S = 3;

// clips.json: the Twitch clips viewers made of this VOD (empty for other sources). Offsets are
// VOD seconds, which equal audio seconds: the audio is the whole VOD from 0.
export const TwitchClipsSchema = z.array(
  z.object({
    offsetS: z.number(),
    durationS: z.number(),
    views: z.number().int(),
    gameId: z.string(),
  }),
);
export type TwitchClips = z.infer<typeof TwitchClipsSchema>;

// chat.json (Phase 15): chat messages per VOD second (empty when the platform's chat can't be read).
export const ChatSchema = z.object({ rate: z.array(z.number()) });
export type Chat = z.infer<typeof ChatSchema>;
export const NO_CHAT: Chat = { rate: [] };
// A spike is chat running this many times its rolling median over CHAT_BASE_S. Chat reacts up to
// CHAT_LAG_S after the moment: the stream delay plus typing.
export const CHAT_SPIKE = 3;
export const CHAT_BASE_S = 600;
export const CHAT_LAG_S = 15;

export const SignalsSchema = z.object({
  sentences: z.array(
    z.object({
      index: z.number().int(),
      loudnessLufs: z.number().nullable(),
      // The loudest 0.1 s sample (Phase 17); missing in signals.json written before.
      peakLufs: z.number().nullable().optional(),
      wordsPerSecond: z.number(),
      speakerSwitch: z.boolean(),
    }),
  ),
});
export type Signals = z.infer<typeof SignalsSchema>;

// media.json (Phase 9, sections mode): the source's length, known from its audio before any video
// is downloaded.
export const MediaSchema = z.object({ durationS: z.number() });
export type Media = z.infer<typeof MediaSchema>;

// video/index.json: the video files a job has, each with the source times it covers. A link's job
// downloads only the stretches its Shorts can use; a local file (or the eval) has one entry for the
// whole source.mp4.
export const VideoIndexSchema = z.object({
  // Empty when no Short was designed (no video needed).
  sections: z.array(z.object({ file: z.string(), start: z.number(), end: z.number() })),
});
export type VideoIndex = z.infer<typeof VideoIndexSchema>;
export type VideoSection = VideoIndex['sections'][number];
