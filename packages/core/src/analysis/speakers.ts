// Speaker → face mapping v1 (ADR-0006): a face belongs to the diarized speaker during whose turns
// its mouth moves most. Per shot, because face tracks reset at every camera cut.
import type { FaceTrack, SpeakerMap, Word } from '@snipster/shared';
import { mean } from './mean.ts';

const MAX_SAMPLE_GAP_S = 0.5;
const WORD_SLACK_S = 0.15;
const MIN_SAMPLES = 5;
// Mean frame-to-frame jawOpen change below this is a still mouth (blendshapes are 0..1).
const MIN_MOVEMENT = 0.02;
// Only one speaker talked while the face was visible: the moving mouth is probably theirs (the
// camera usually shows the speaker), but a listener's mouth moves too, so nothing is contrasted.
const UNCONTRASTED_CONFIDENCE = 0.3;

type Candidate = { trackId: string; speaker: string; movement: number; confidence: number };

// Speaker of the word covering time t, or null in pauses.
function speakerAtTime(words: readonly Word[], t: number): string | null {
  let low = 0;
  let high = words.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((words[mid]?.start ?? 0) <= t) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  const word = words[low];
  return word && word.start <= t && t <= word.end + WORD_SLACK_S ? word.speaker : null;
}

// Mean mouth movement of one track per speaker who was talking at the time.
function movementBySpeaker(words: readonly Word[], track: FaceTrack): Map<string, number[]> {
  const bySpeaker = new Map<string, number[]>();
  track.samples.forEach((sample, i) => {
    const previous = track.samples[i - 1];
    const speaker = speakerAtTime(words, sample.t);
    if (!previous || !speaker || sample.t - previous.t > MAX_SAMPLE_GAP_S) {
      return;
    }
    const list = bySpeaker.get(speaker) ?? [];
    list.push(Math.abs(sample.jawOpen - previous.jawOpen));
    bySpeaker.set(speaker, list);
  });
  return bySpeaker;
}

function candidates(words: readonly Word[], track: FaceTrack): Candidate[] {
  const means = [...movementBySpeaker(words, track)]
    .filter(([, values]) => values.length >= MIN_SAMPLES)
    .map(([speaker, values]) => ({ speaker, movement: mean(values) }));
  return means
    .filter((m) => m.movement >= MIN_MOVEMENT)
    .map((m) => {
      const others = means.filter((o) => o.speaker !== m.speaker).map((o) => o.movement);
      const confidence = others.length
        ? (m.movement - Math.max(...others)) / m.movement
        : UNCONTRASTED_CONFIDENCE;
      return { trackId: track.id, ...m, confidence };
    })
    .filter((c) => c.confidence > 0);
}

// Greedy, strongest evidence first: one speaker per face and one face per speaker in a shot.
function assignShot(words: readonly Word[], tracks: readonly FaceTrack[]): Map<string, Candidate> {
  const all = tracks
    .flatMap((track) => candidates(words, track))
    .sort((a, b) => b.confidence * b.movement - a.confidence * a.movement);
  const chosen = new Map<string, Candidate>();
  const usedSpeakers = new Set<string>();
  for (const candidate of all) {
    if (!chosen.has(candidate.trackId) && !usedSpeakers.has(candidate.speaker)) {
      chosen.set(candidate.trackId, candidate);
      usedSpeakers.add(candidate.speaker);
    }
  }
  return chosen;
}

export function mapSpeakers(words: readonly Word[], tracks: readonly FaceTrack[]): SpeakerMap {
  const chosen = new Map<string, Candidate>();
  for (const shot of new Set(tracks.map((track) => track.shot))) {
    const inShot = tracks.filter((track) => track.shot === shot);
    for (const [trackId, candidate] of assignShot(words, inShot)) {
      chosen.set(trackId, candidate);
    }
  }
  return {
    tracks: tracks.map((track) => {
      const candidate = chosen.get(track.id);
      return {
        trackId: track.id,
        shot: track.shot,
        speaker: candidate?.speaker ?? null,
        confidence: candidate ? Math.round(candidate.confidence * 100) / 100 : 0,
      };
    }),
  };
}
