import type { AudioScores } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { toAudioEvents } from './audio-events.ts';

// 1 s hop, 2 s windows; columns: laughter, music.
const scores = (rows: number[][]): AudioScores => ({
  hopS: 1,
  windowS: 2,
  labels: ['laughter', 'music'],
  scores: rows,
});

describe('toAudioEvents', () => {
  it('merges consecutive windows above the threshold into one range with the peak score', () => {
    const events = toAudioEvents(
      scores([
        [0.1, 0],
        [0.6, 0],
        [0.9, 0],
        [0.1, 0],
      ]),
    );
    expect(events.events).toEqual([{ label: 'laughter', start: 1, end: 4, confidence: 0.9 }]);
  });

  it('keeps separate ranges for separate labels, ordered by start', () => {
    const events = toAudioEvents(
      scores([
        [0, 0.8],
        [0, 0.8],
        [0, 0],
        [0.5, 0],
      ]),
    );
    expect(events.events.map((e) => [e.label, e.start])).toEqual([
      ['music', 0],
      ['laughter', 3],
    ]);
  });

  it('ignores scores below the threshold', () => {
    expect(
      toAudioEvents(
        scores([
          [0.2, 0.1],
          [0.24, 0],
        ]),
      ).events,
    ).toEqual([]);
  });
});
