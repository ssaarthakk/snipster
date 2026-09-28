import type { Sentence, Transcript, Word } from '@snipster/shared';

// Test helper: a transcript from [start, end, speaker, text] rows. Words share the sentence
// time evenly, and indices are global, like transcript.json.
export type Row = readonly [start: number, end: number, speaker: string, text: string];

export function transcriptOf(
  rows: readonly Row[],
  lowConfidence: readonly number[] = [],
): Transcript {
  const words: Word[] = [];
  const sentences: Sentence[] = rows.map(([start, end, speaker, text], index) => {
    const texts = text.split(' ');
    const step = (end - start) / texts.length;
    const firstWord = words.length;
    texts.forEach((word, i) => {
      words.push({
        index: words.length,
        text: word,
        start: start + i * step,
        end: start + (i + 1) * step,
        confidence: 0.9,
        speaker,
      });
    });
    const low = lowConfidence.includes(index);
    return {
      index,
      start,
      end,
      speaker,
      text,
      confidence: low ? 0.4 : 0.9,
      lowConfidence: low,
      firstWord,
      lastWord: words.length - 1,
    };
  });
  return { language: 'en', speakers: [...new Set(rows.map((row) => row[2]))], words, sentences };
}
