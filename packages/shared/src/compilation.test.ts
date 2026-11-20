import { describe, expect, it } from 'vitest';
import { compilationSchema } from './compilation.ts';

// Ten words a second: word i starts at 0.1 i.
const words = Array.from({ length: 100 }, (_, i) => ({
  text: `w${i}`,
  start: i / 10,
  end: i / 10 + 0.08,
}));
const candidates = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: `c${n}`,
  file: `f${n}`,
  title: 't',
  streamer: 's',
  url: 'u',
  words,
}));
const clip = (n: number, from = 0, to = 59) => ({
  clip: `c${n}`,
  from,
  to,
  label: 'L',
  caption: 'C',
  narration: null,
});
const pick = (clips: unknown[], kind = 'ranking') => ({
  kind,
  title: 'T',
  clips,
  meta: { title: 't', description: '', hashtags: [] },
});
const issues = (value: unknown) => {
  const result = compilationSchema(candidates).safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe('compilationSchema', () => {
  it('does accept a five-clip ranking of 6 s clips', () => {
    expect(issues(pick([1, 2, 3, 4, 5].map((n) => clip(n))))).toEqual([]);
  });

  it('does reject a ranking without exactly five clips, and a clip used twice', () => {
    expect(issues(pick([1, 2, 3, 3].map((n) => clip(n))))).toEqual([
      'a ranking has exactly 5 clips',
      'use each clip once',
    ]);
  });

  it('does reject a clip that is too short or out of range, and a total that is too short', () => {
    const result = issues(pick([clip(1, 0, 10), clip(2, 50, 120), clip(3), clip(4)], 'montage'));
    expect(result).toEqual([
      'clip c1: words 0–10 run 0.0–1.1 s (1.1 s); keep each 2.5–12 s',
      'clip c2: words 50–120 must be in order within 0–99',
      'the clips last 13.0 s; keep them 20–55 s',
    ]);
  });
});
