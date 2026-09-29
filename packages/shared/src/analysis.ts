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

const AudioInfoSchema = z.object({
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

export const SignalsSchema = z.object({
  sentences: z.array(
    z.object({
      index: z.number().int(),
      loudnessLufs: z.number().nullable(),
      wordsPerSecond: z.number(),
      speakerSwitch: z.boolean(),
      smile: z.number(),
      surprise: z.number(),
    }),
  ),
});
export type Signals = z.infer<typeof SignalsSchema>;
