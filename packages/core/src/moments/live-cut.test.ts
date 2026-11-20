import { describe, expect, it } from 'vitest';
import { type Row, transcriptOf } from '../test-transcript.ts';
import { chatSpikes } from './chat-spikes.ts';
import { liveChat, spikeCandidate } from './live-cut.ts';
import { mergeCandidates } from './merge.ts';

const live = (spikeS: number, ratio = 6) => ({ spikeS, ratio, channel: 'Kai Cenat' });

// 14 sentences of 10 s: a 140 s cut.
const rows: Row[] = Array.from({ length: 14 }, (_, i) => [i * 10, i * 10 + 10, 'S0', `line ${i}`]);
const transcript = transcriptOf(rows);

describe('liveChat', () => {
  it('does give chat one spike, in the window the cut’s moment is in, at its ratio', () => {
    expect(chatSpikes(liveChat(live(94)))).toEqual([{ atS: 90, ratio: 6 }]);
  });

  it('does raise a weak spike (YouTube’s sampled chat) to one the pipeline tags', () => {
    expect(chatSpikes(liveChat(live(94, 1.4)))).toEqual([{ atS: 90, ratio: 3 }]);
  });
});

describe('spikeCandidate', () => {
  it('does take the sentences from 25 s before the spike to 15 s after', () => {
    expect(spikeCandidate(transcript, live(94))[0]?.ranges).toEqual([{ from: 6, to: 10 }]);
  });

  it('does take the nearest sentence when nobody spoke around the spike', () => {
    const early = transcriptOf(rows.slice(0, 3));
    expect(spikeCandidate(early, live(94))[0]?.ranges).toEqual([{ from: 2, to: 2 }]);
  });

  it('does pick the silent sentences around the spike', () => {
    const quiet = transcriptOf([
      [0, 50, 'S0', 'we start here'],
      [50, 60, '', ''],
      [60, 70, '', ''],
      [70, 80, '', ''],
      [80, 90, '', ''],
      [90, 100, '', ''],
      [100, 110, '', ''],
      [110, 140, 'S0', 'that was insane'],
    ]);
    expect(spikeCandidate(quiet, live(94))[0]?.ranges).toEqual([{ from: 2, to: 6 }]);
  });

  it('does give no candidate for an empty transcript', () => {
    expect(spikeCandidate(transcriptOf([]), live(94))).toEqual([]);
  });
});

describe('mergeCandidates for a live cut', () => {
  it('does make the stretch around the spike the moment when Claude picked none', () => {
    const merged = mergeCandidates(transcript, [{ lens: 'story', candidates: [] }], {
      live: live(94),
    });
    expect(merged.candidates).toHaveLength(1);
    expect(merged.candidates[0]).toMatchObject({ ranges: [{ from: 6, to: 10 }] });
    expect(merged.candidates[0]?.flags?.at(-1)).toContain('Claude picked no moment');
    expect(merged.checks?.found).toBe(0);
  });
});
