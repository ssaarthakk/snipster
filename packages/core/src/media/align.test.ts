import { describe, expect, it } from 'vitest';
import { crossCorrelate } from './align.ts';

// Repeatable noise (a stream's audio is noise-like enough for correlation to find it).
function noise(length: number, seed: number): Float32Array {
  let state = seed;
  return Float32Array.from({ length }, () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 30 - 1;
  });
}

describe('crossCorrelate', () => {
  it('finds where a piece sits in the longer audio', () => {
    const reference = noise(4000, 7);
    const piece = reference.slice(1234, 2234);
    const { lag, score } = crossCorrelate(piece, reference);
    expect(lag).toBe(1234);
    expect(score).toBeGreaterThan(0.99);
  });

  it('still finds it under added noise (a re-encoded stream)', () => {
    const reference = noise(4000, 7);
    const hiss = noise(1000, 99);
    const piece = reference.slice(300, 1300).map((v, i) => v + 0.3 * (hiss[i] ?? 0));
    const { lag, score } = crossCorrelate(piece, reference);
    expect(lag).toBe(300);
    expect(score).toBeGreaterThan(0.8);
  });

  it('scores unrelated audio low', () => {
    expect(crossCorrelate(noise(1000, 3), noise(4000, 5)).score).toBeLessThan(0.3);
  });
});
