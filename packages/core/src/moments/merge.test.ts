import type { Candidate } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type Row, transcriptOf } from '../test-transcript.ts';
import { mergeCandidates, overlap } from './merge.ts';

// 40 sentences of 10 s each; sentence 30 is low-confidence.
const rows: Row[] = Array.from({ length: 40 }, (_, i) => [i * 10, i * 10 + 10, 'S0', `line ${i}`]);
const transcript = transcriptOf(rows, [30]);

const candidate = (from: number, to: number, score: number, extra: Partial<Candidate> = {}) => ({
  ranges: [{ from, to }],
  score,
  hook: `hook ${from}`,
  payoff: `payoff ${to}`,
  needsContext: false,
  why: `why ${from}-${to}`,
  ...extra,
});

// A live cut whose chat spiked 90 s in.
const LIVE = { spikeS: 90, ratio: 4, channel: 'Kai Cenat' };

describe('mergeCandidates', () => {
  it('merges the same moment found by two passes, with a consensus bonus and both reasons', () => {
    const merged = mergeCandidates(transcript, [
      { lens: 'story', candidates: [candidate(2, 5, 70)] },
      { lens: 'emotion', candidates: [candidate(3, 5, 80)] },
    ]);
    expect(merged.candidates).toHaveLength(1);
    expect(merged.candidates[0]).toMatchObject({
      id: 'c01',
      ranges: [{ from: 3, to: 5 }],
      spans: [{ start: 30, end: 60 }],
      score: 90,
      lenses: ['emotion', 'story'],
      reasons: ['emotion: why 3-5', 'story: why 2-5'],
    });
  });

  it('keeps moments that overlap by half or less apart', () => {
    const merged = mergeCandidates(transcript, [
      { lens: 'story', candidates: [candidate(2, 5, 70)] },
      { lens: 'emotion', candidates: [candidate(4, 7, 70)] },
    ]);
    expect(merged.candidates).toHaveLength(2);
  });

  // Needs context, too short, too long, relies on the low-confidence sentence 30, and a clean one.
  const checked = [
    candidate(0, 2, 90, { needsContext: true }),
    candidate(5, 5, 90),
    candidate(10, 19, 90),
    candidate(29, 30, 90),
    candidate(20, 22, 50),
  ];

  it('does drop a VOD moment that needs context or is too short or long', () => {
    const merged = mergeCandidates(transcript, [{ lens: 'story', candidates: checked }]);
    expect(merged.candidates.map((c) => c.ranges[0]?.from)).toEqual([20, 29]);
    expect(merged.checks).toEqual({ found: 5, context: 1, length: 2, unclear: 0 });
  });

  it('does keep a VOD moment with unclear words, flagged', () => {
    const merged = mergeCandidates(transcript, [{ lens: 'story', candidates: checked }]);
    expect(merged.candidates.map((c) => c.flags?.length ?? 0)).toEqual([0, 1]);
    expect(merged.candidates[1]?.flags?.[0]).toContain('unclear');
  });

  it('does drop nothing from a live cut, and flags every failed check', () => {
    const merged = mergeCandidates(transcript, [{ lens: 'story', candidates: checked }], {
      live: LIVE,
    });
    expect(merged.candidates.map((c) => c.flags?.length ?? 0)).toEqual([1, 1, 1, 0, 1]);
    expect(merged.checks).toEqual({ found: 5, context: 0, length: 0, unclear: 0 });
  });

  it('does keep the clean framing when a moment is found both clean and flagged', () => {
    const passes = [
      { lens: 'story' as const, candidates: [candidate(25, 29, 95, { needsContext: true })] },
      { lens: 'emotion' as const, candidates: [candidate(26, 29, 60)] },
    ];
    const merged = mergeCandidates(transcript, passes, { live: LIVE });
    expect(merged.candidates).toHaveLength(1);
    expect(merged.candidates[0]).toMatchObject({ ranges: [{ from: 26, to: 29 }] });
    expect(merged.candidates[0]?.flags).toBeUndefined();
  });

  it('keeps the 16 best and numbers them by start time', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      ranges: [{ from: i * 2, to: i * 2 + 1 }],
      score: i,
      hook: '',
      payoff: '',
      needsContext: false,
      why: '',
    }));
    const merged = mergeCandidates(transcript, [{ lens: 'shorts', candidates: many }]);
    expect(merged.candidates).toHaveLength(16);
    // Scores 19..0; score 15 covers the low-confidence sentence 30, so 19..3 remain.
    expect(merged.candidates[0]).toMatchObject({ id: 'c01', score: 3, spans: [{ start: 60 }] });
    expect(merged.candidates.at(-1)?.id).toBe('c16');
  });

  it('keeps a low-score moment when it overlaps a clip at or above the median views', () => {
    // Scores 50..69 on sentence pairs; 65 covers the low-confidence sentence 30. By score alone
    // the 16 kept are 53..69 without 65.
    const many = Array.from({ length: 20 }, (_, i) => candidate(i * 2, i * 2 + 1, 50 + i));
    const clip = (offsetS: number, views: number) => ({
      offsetS,
      durationS: 10,
      views,
      gameId: 'g',
    });
    // Hot clips on score 50 (0–20 s) and score 59 (180–200 s); a below-median one on score 51.
    const clips = [clip(5, 900), clip(185, 900), clip(25, 1)];
    const merged = mergeCandidates(transcript, [{ lens: 'shorts', candidates: many }], { clips });
    const scores = merged.candidates.map((c) => c.score).sort((a, b) => a - b);
    expect(scores).toEqual([50, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 66, 67, 68, 69]);
  });

  it('does fill the clip slots left over with chat-spike moments, strongest first', () => {
    // As above, scores 50..69. One hot clip on score 50, so 4 of the 5 slots go to chat.
    const many = Array.from({ length: 20 }, (_, i) => candidate(i * 2, i * 2 + 1, 50 + i));
    const clips = [{ offsetS: 5, durationS: 10, views: 900, gameId: 'g' }];
    // A spike 15 s into scores 51..55 (each 20 s long), so only that moment is before it.
    const spikes = [3, 9, 4, 5, 6].map((ratio, i) => ({ atS: (i + 1) * 20 + 15, ratio }));
    const merged = mergeCandidates(transcript, [{ lens: 'shorts', candidates: many }], {
      clips,
      spikes,
    });
    const scores = merged.candidates.map((c) => c.score).sort((a, b) => a - b);
    expect(scores).toEqual([50, 52, 53, 54, 55, 58, 59, 60, 61, 62, 63, 64, 66, 67, 68, 69]);
  });

  it('measures a setup + payoff candidate by its ranges only', () => {
    const merged = mergeCandidates(transcript, [
      {
        lens: 'story',
        candidates: [
          {
            ...candidate(0, 0, 60),
            ranges: [
              { from: 0, to: 0 },
              { from: 8, to: 9 },
            ],
          },
        ],
      },
    ]);
    expect(merged.candidates[0]?.durationS).toBe(30);
  });
});

describe('overlap', () => {
  it('sums the overlap of every span pair', () => {
    expect(
      overlap(
        [
          { start: 0, end: 10 },
          { start: 20, end: 30 },
        ],
        [{ start: 5, end: 25 }],
      ),
    ).toBe(10);
  });
});

describe('mergeCandidates with ticks (17a)', () => {
  it('does count only spoken words toward an unclear moment', () => {
    // A low-confidence spoken sentence, then 20 s without speech (20 ticks).
    const quiet = transcriptOf(
      [
        [0, 10, 'S0', 'line 0'],
        [10, 20, '', ''],
        [20, 30, '', ''],
      ],
      [0],
    );
    const merged = mergeCandidates(quiet, [{ lens: 'story', candidates: [candidate(0, 2, 90)] }]);
    expect(merged.candidates[0]?.flags).toEqual([expect.stringContaining('unclear')]);
  });
});
