import { z } from 'zod';

// music.json (the music step, 16b): each Short's bed, by its nn: a track copied into the job folder,
// where in the looped track the Short starts, and the track's loudness, so render sets it under
// the stream.
const MusicBedSchema = z.object({ file: z.string(), offsetS: z.number(), lufs: z.number() });
export type MusicBed = z.infer<typeof MusicBedSchema>;

export const MusicFileSchema = z.object({ shorts: z.record(z.string(), MusicBedSchema) });
