import { describe, expect, it } from 'vitest';
import { type Row, transcriptOf } from '../test-transcript.ts';
import { discoveryParts } from './chunks.ts';

// One sentence per minute.
const minutes = (count: number) =>
  transcriptOf(
    Array.from({ length: count }, (_, i): Row => [i * 60, i * 60 + 60, 'A', `minute ${i}`]),
  ).sentences;

describe('discoveryParts', () => {
  it('keeps a video up to 2.5 h in one part', () => {
    expect(discoveryParts(minutes(150))).toEqual([{ from: 0, to: 149 }]);
  });

  it('splits a 5 h stream into 2 h parts that overlap by 10 minutes', () => {
    expect(discoveryParts(minutes(300))).toEqual([
      { from: 0, to: 119 },
      { from: 110, to: 229 },
      { from: 220, to: 299 },
    ]);
  });

  it('handles an empty transcript', () => {
    expect(discoveryParts([])).toEqual([{ from: 0, to: 0 }]);
  });
});
