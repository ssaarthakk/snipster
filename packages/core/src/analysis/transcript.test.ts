import type { AsrOutput, Turn } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { buildTranscript } from './transcript.ts';

type RawWord = AsrOutput['words'][number];
const w = (
  text: string,
  start: number | null,
  end: number | null,
  score: number | null = 0.9,
): RawWord => ({
  text,
  start,
  end,
  score,
});
const asr = (...words: RawWord[]): AsrOutput => ({ language: 'en', words });
const turn = (speaker: string, start: number, end: number): Turn => ({ speaker, start, end });
// A source that ends on its last word: no silence after it.
const speech = (raw: AsrOutput, turns: readonly Turn[]) => buildTranscript(raw, turns, 0);

describe('buildTranscript', () => {
  it('numbers words globally and splits sentences at end punctuation', () => {
    const t = speech(
      asr(
        w('Hello', 0, 0.4),
        w('there.', 0.5, 0.9),
        w('How', 1.0, 1.2),
        w('are', 1.2, 1.4),
        w('you?', 1.4, 1.8),
      ),
      [turn('SPEAKER_00', 0, 2)],
    );
    expect(t.words.map((word) => word.index)).toEqual([0, 1, 2, 3, 4]);
    expect(t.sentences.map((s) => [s.text, s.firstWord, s.lastWord])).toEqual([
      ['Hello there.', 0, 1],
      ['How are you?', 2, 4],
    ]);
  });

  it('splits a sentence at a pause longer than 0.8 s', () => {
    const t = speech(asr(w('so', 0, 0.3), w('anyway', 1.2, 1.6)), [turn('A', 0, 2)]);
    expect(t.sentences).toHaveLength(2);
  });

  // 40 unpunctuated words, 0.5 s apart with 0.1 s gaps; a longer pause after word 11.
  const runOn = (clauseAt?: number) =>
    Array.from({ length: 40 }, (_, i) => {
      const start = i * 0.5 + (i > 11 ? 0.4 : 0);
      return w(i === clauseAt ? `w${i},` : `w${i}`, start, start + 0.4);
    });

  it('splits an unpunctuated run-on longer than 15 s at its longest pause', () => {
    const t = speech(asr(...runOn()), [turn('A', 0, 30)]);
    expect(t.sentences.map((s) => [s.firstWord, s.lastWord])).toEqual([
      [0, 11],
      [12, 39],
    ]);
  });

  it('prefers a comma over an equal pause when splitting a run-on', () => {
    const t = speech(
      asr(
        ...runOn(20).map((word, i) =>
          i > 11 ? { ...word, start: (word.start ?? 0) - 0.4, end: (word.end ?? 0) - 0.4 } : word,
        ),
      ),
      [turn('A', 0, 30)],
    );
    expect(t.sentences.map((s) => s.lastWord)).toEqual([20, 39]);
  });

  it('does not split off a part shorter than 3 s, even at the longest pause', () => {
    // A 0.7 s pause after word 1 (1 s in), still under the 0.8 s sentence gap.
    const words = runOn().map((word, i) =>
      i > 1 ? { ...word, start: (word.start ?? 0) + 0.6, end: (word.end ?? 0) + 0.6 } : word,
    );
    const t = speech(asr(...words), [turn('A', 0, 30)]);
    expect(t.sentences.map((s) => s.lastWord)).toEqual([11, 39]);
  });

  it('splits a sentence where the speaker changes', () => {
    const t = speech(asr(w('yes', 0, 0.3), w('no', 0.35, 0.6)), [
      turn('A', 0, 0.32),
      turn('B', 0.32, 1),
    ]);
    expect(t.sentences.map((s) => s.speaker)).toEqual(['A', 'B']);
    expect(t.speakers).toEqual(['A', 'B']);
  });

  it('spreads words without alignment times evenly between their neighbours', () => {
    const t = speech(asr(w('in', 0, 1), w('2023', null, null, null), w('we', 2, 3)), [
      turn('A', 0, 3),
    ]);
    expect(t.words[1]).toMatchObject({ start: 1, end: 2 });
  });

  it('never gives an unaligned word a negative duration when its neighbours overlap', () => {
    const t = speech(asr(w('a', 0, 1.2), w('4', null, null, null), w('b.', 1, 2)), [
      turn('A', 0, 2),
    ]);
    expect(t.words.every((word) => word.end >= word.start)).toBe(true);
  });

  it('gives unaligned words the average confidence of the aligned ones', () => {
    const t = speech(asr(w('a', 0, 1, 0.8), w('4', null, null, null), w('b.', 2, 3, 0.6)), [
      turn('A', 0, 3),
    ]);
    expect(t.words[1]?.confidence).toBeCloseTo(0.7);
  });

  it('flags sentences whose mean confidence is below 0.6', () => {
    const t = speech(asr(w('mumble', 0, 1, 0.3), w('mumble.', 1, 2, 0.5)), [turn('A', 0, 2)]);
    expect(t.sentences[0]?.lowConfidence).toBe(true);
  });

  it('assigns a word outside every turn to the nearest speaker', () => {
    const t = speech(asr(w('late', 5, 5.5)), [turn('A', 0, 1), turn('B', 3, 4.8)]);
    expect(t.words.find((word) => !word.silent)?.speaker).toBe('B');
  });

  it('uses one default speaker when diarization found none', () => {
    const t = speech(asr(w('solo.', 0, 1)), []);
    expect(t.speakers).toEqual(['SPEAKER_00']);
  });

  it('drops empty words', () => {
    const t = speech(asr(w(' ', 0, 0.1), w('ok.', 0.2, 0.5)), [turn('A', 0, 1)]);
    expect(t.words.map((word) => word.text)).toEqual(['ok.']);
  });

  it('does number words and sentences in time order with the silence between them', () => {
    const t = buildTranscript(asr(w('Go.', 4, 5), w('Wow.', 9, 10)), [turn('A', 0, 10)], 14);
    expect(t.sentences.map((s) => [s.text, s.silent ?? false, s.firstWord, s.lastWord])).toEqual([
      ['', true, 0, 3],
      ['Go.', false, 4, 4],
      ['', true, 5, 8],
      ['Wow.', false, 9, 9],
      ['', true, 10, 13],
    ]);
    expect(t.words.map((word) => word.index)).toEqual([...Array(14).keys()]);
    expect(t.sentences.map((s) => s.index)).toEqual([0, 1, 2, 3, 4]);
    expect(t.speakers).toEqual(['A']);
  });

  it('does give a file without speech only silent sentences', () => {
    const t = buildTranscript(asr(), [], 12);
    expect(t.sentences.map((s) => [s.start, s.end, s.speaker, s.confidence])).toEqual([
      [0, 6, '', 1],
      [6, 12, '', 1],
    ]);
    expect(t.speakers).toEqual([]);
  });
});
