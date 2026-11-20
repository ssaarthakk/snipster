import { describe, expect, it } from 'vitest';
import { checkNarration } from './narration.ts';
import type { Word } from './transcript.ts';

// Word i spans [i, i + 0.5]; after word 5 the speaker pauses 2 s (word 6 starts at 8).
const words: Word[] = Array.from({ length: 12 }, (_, i) => {
  const start = i <= 5 ? i : i + 2;
  return { index: i, text: `w${i}`, start, end: start + 0.5, confidence: 0.9, speaker: 'A' };
});
const anchors = { ranges: [{ from: 0, to: 11 }], frozen: null };

describe('checkNarration', () => {
  it('takes lines that fit their room', () => {
    const lines = [
      { at: 'start' as const, text: 'He had no idea what was coming next.' },
      { at: 5, text: 'Then the cops showed up.' },
      { at: 'end' as const, text: 'He never played again.' },
    ];
    expect(checkNarration(words, lines, anchors)).toEqual([]);
  });

  it('asks for at least one line', () => {
    expect(checkNarration(words, [], anchors)).toEqual(['write 1–4 narration lines']);
  });

  it('caps a word line at the pause after it (2.5 s fits 6 words)', () => {
    const errors = checkNarration(
      words,
      [{ at: 5, text: 'one two three four five six seven' }],
      anchors,
    );
    expect(errors).toEqual(['narration at word 5 has 7 words; 2.5 s fits 6']);
  });

  it('refuses a word with no real pause after it', () => {
    const [error] = checkNarration(words, [{ at: 2, text: 'Too short here' }], anchors);
    expect(error).toContain('the pause after it is 0.5 s, too short');
  });

  it('refuses a word outside the Short, and two lines on one anchor', () => {
    const lines = [
      { at: 5, text: 'Then it happened.' },
      { at: 5, text: 'Again.' },
    ];
    expect(checkNarration(words, lines, { ranges: [{ from: 6, to: 11 }], frozen: null })).toEqual([
      'narration: one line per anchor',
      "narration at word 5: that word is not in the Short's hook or segments",
      "narration at word 5: that word is not in the Short's hook or segments",
    ]);
  });

  it('gives start and end lines 4 s (10 words)', () => {
    const text = 'one two three four five six seven eight nine ten eleven';
    expect(checkNarration(words, [{ at: 'start', text }], anchors)).toEqual([
      'narration at "start" has 11 words; 4.0 s fits 10',
    ]);
  });

  it('does give a guess line on its freeze word 4 s, even with no pause after it', () => {
    const lines = [{ at: 2, text: 'Does he make this jump?' }];
    expect(checkNarration(words, lines, { ...anchors, frozen: 2 })).toEqual([]);
  });
});

describe('checkNarration with ticks', () => {
  // w0–w5 spoken (i to i + 0.5), three 1 s ticks from 5.5 to 8.5, then w9–w11 spoken.
  const quiet: Word[] = Array.from({ length: 12 }, (_, i) => {
    if (i >= 6 && i <= 8) {
      const start = 5.5 + (i - 6);
      return {
        index: i,
        text: '',
        start,
        end: start + 1,
        confidence: 1,
        speaker: '',
        silent: true,
      };
    }
    const start = i <= 5 ? i : i - 0.5;
    return { index: i, text: `w${i}`, start, end: start + 0.5, confidence: 0.9, speaker: 'A' };
  });
  const all = { ranges: [{ from: 0, to: 11 }], frozen: null };

  it('does give a spoken anchor its whole silent stretch', () => {
    const lines = [{ at: 5, text: 'one two three four five six seven eight' }];
    expect(checkNarration(quiet, lines, all)).toEqual([]);
  });

  it('does refuse an anchor on a tick that is cut', () => {
    expect(checkNarration(quiet, [{ at: 7, text: 'Then it happened.' }], all)).toEqual([
      'narration at word 7: that silence is cut; anchor the spoken word before it',
    ]);
  });
});
