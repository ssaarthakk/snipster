// Per-sentence signals that Phase 2 turns into transcript tags ([LOUD], …). From the audio and the
// transcript only: since Phase 9 moments are found before any video is downloaded.
import type { Signals, Transcript } from '@snipster/shared';
import { mean } from './mean.ts';

export type LoudnessSample = { readonly t: number; readonly lufs: number };

// ebur128 reports silence as about -120 LUFS; those samples would drag every mean down.
const SILENCE_LUFS = -70;

const within = (t: number, start: number, end: number) => t >= start && t <= end;

function meanLoudness(samples: readonly LoudnessSample[], start: number, end: number) {
  const values = samples.filter((s) => within(s.t, start, end) && s.lufs > SILENCE_LUFS);
  if (!values.length) {
    return null;
  }
  return Math.round(mean(values.map((s) => s.lufs)) * 10) / 10;
}

export function computeSignals(
  transcript: Transcript,
  loudness: readonly LoudnessSample[],
): Signals {
  return {
    sentences: transcript.sentences.map((sentence, i) => {
      const duration = Math.max(sentence.end - sentence.start, 0.1);
      const wordCount = sentence.lastWord - sentence.firstWord + 1;
      return {
        index: sentence.index,
        loudnessLufs: meanLoudness(loudness, sentence.start, sentence.end),
        wordsPerSecond: Math.round((wordCount / duration) * 10) / 10,
        speakerSwitch: i > 0 && transcript.sentences[i - 1]?.speaker !== sentence.speaker,
      };
    }),
  };
}
