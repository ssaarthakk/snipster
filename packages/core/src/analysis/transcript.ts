// asr.json + diarization.json → transcript.json (product-plan §6 S3).
import type { AsrOutput, Sentence, Transcript, Turn, Word } from '@snipster/shared';
import { mean } from './mean.ts';

const SENTENCE_GAP_S = 0.8;
const LOW_CONFIDENCE = 0.6;
const DEFAULT_SPEAKER = 'SPEAKER_00';
const SENTENCE_END = /[.?!]["')\]]*$/;

type Timed = { text: string; start: number; end: number; confidence: number };

// Alignment leaves some words (numbers, symbols) without times: spread each run of them evenly
// between the aligned neighbours.
function fillTimes(words: AsrOutput['words']): Timed[] {
  const known = words.flatMap((word) => (word.score === null ? [] : [word.score]));
  const fallbackConfidence = mean(known);
  const timed: Timed[] = [];
  let unaligned: AsrOutput['words'] = [];
  const flushUnaligned = (to: number) => {
    const from = timed.at(-1)?.end ?? 0;
    // Aligned neighbours can overlap; never produce negative durations.
    const step = Math.max(0, to - from) / (unaligned.length || 1);
    unaligned.forEach((word, k) => {
      const start = from + step * k;
      const confidence = word.score ?? fallbackConfidence;
      timed.push({ text: word.text, start, end: start + step, confidence });
    });
    unaligned = [];
  };
  for (const word of words) {
    if (word.start === null || word.end === null) {
      unaligned.push(word);
      continue;
    }
    flushUnaligned(word.start);
    const confidence = word.score ?? fallbackConfidence;
    timed.push({ text: word.text, start: word.start, end: word.end, confidence });
  }
  flushUnaligned(timed.at(-1)?.end ?? 0);
  return timed;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

const distance = (start: number, end: number, turn: Turn) =>
  end < turn.start ? turn.start - end : Math.max(0, start - turn.end);

function speakerAt(start: number, end: number, turns: readonly Turn[]): string {
  let best: Turn | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const turn of turns) {
    const score = overlap(start, end, turn.start, turn.end) - distance(start, end, turn);
    if (score > bestScore) {
      best = turn;
      bestScore = score;
    }
  }
  return best?.speaker ?? DEFAULT_SPEAKER;
}

function toSentence(words: readonly Word[], index: number): Sentence {
  const first = words[0];
  const last = words.at(-1);
  const confidence = mean(words.map((word) => word.confidence));
  return {
    index,
    start: first?.start ?? 0,
    end: last?.end ?? 0,
    speaker: first?.speaker ?? DEFAULT_SPEAKER,
    text: words.map((word) => word.text).join(' '),
    confidence,
    lowConfidence: confidence < LOW_CONFIDENCE,
    firstWord: first?.index ?? 0,
    lastWord: last?.index ?? 0,
  };
}

function splitOnBoundaries(words: readonly Word[]): Word[][] {
  const groups: Word[][] = [];
  let current: Word[] = [];
  words.forEach((word, i) => {
    current.push(word);
    const next = words[i + 1];
    const ends =
      !next ||
      SENTENCE_END.test(word.text) ||
      next.start - word.end > SENTENCE_GAP_S ||
      next.speaker !== word.speaker;
    if (ends) {
      groups.push(current);
      current = [];
    }
  });
  return groups;
}

// Whisper sometimes drops punctuation for a whole stretch, leaving run-on "sentences" of a
// minute. Clips start and end on sentence edges, so those are split at their best pause.
const MAX_SENTENCE_S = 15;
const MIN_PART_S = 3;
const CLAUSE_END = /[,;:—–]["')\]]*$/;
const CLAUSE_BONUS_S = 0.3;

const span = (words: readonly Word[]) => (words.at(-1)?.end ?? 0) - (words[0]?.start ?? 0);

function splitLong(words: readonly Word[]): Word[][] {
  if (span(words) <= MAX_SENTENCE_S) {
    return [[...words]];
  }
  const start = words[0]?.start ?? 0;
  const end = words.at(-1)?.end ?? 0;
  let best = -1;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < words.length - 1; k++) {
    const word = words[k];
    const next = words[k + 1];
    if (!word || !next || word.end - start < MIN_PART_S || end - next.start < MIN_PART_S) {
      continue;
    }
    const score = next.start - word.end + (CLAUSE_END.test(word.text) ? CLAUSE_BONUS_S : 0);
    if (score > bestScore) {
      best = k;
      bestScore = score;
    }
  }
  return best < 0
    ? [[...words]]
    : [...splitLong(words.slice(0, best + 1)), ...splitLong(words.slice(best + 1))];
}

const splitSentences = (words: readonly Word[]): Sentence[] =>
  splitOnBoundaries(words)
    .flatMap(splitLong)
    .map((group, index) => toSentence(group, index));

export function buildTranscript(asr: AsrOutput, turns: readonly Turn[]): Transcript {
  const words: Word[] = fillTimes(asr.words)
    .map((word) => ({ ...word, text: word.text.trim() }))
    .filter((word) => word.text.length > 0)
    .map((word, index) => ({ ...word, index, speaker: speakerAt(word.start, word.end, turns) }));
  return {
    language: asr.language,
    speakers: [...new Set(words.map((word) => word.speaker))],
    words,
    sentences: splitSentences(words),
  };
}
