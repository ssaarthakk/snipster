import { describe, expect, it } from 'vitest';
import { chatSpikes } from './chat-spikes.ts';

// An hour of chat at `base` messages a second, with `bursts` of [startS, lengthS, perS].
function chatOf(base: number, bursts: readonly [number, number, number][] = []) {
  const rate = Array.from({ length: 3600 }, () => base);
  for (const [start, length, perS] of bursts) {
    rate.fill(perS, start, start + length);
  }
  return { rate };
}

describe('chatSpikes', () => {
  it('finds a burst of chat three times its usual rate, merged over its windows', () => {
    expect(chatSpikes(chatOf(2, [[1200, 20, 8]]))).toEqual([{ atS: 1200, ratio: 4 }]);
  });

  it('finds nothing in steady chat or below 3 times the usual rate', () => {
    expect(chatSpikes(chatOf(2))).toEqual([]);
    expect(chatSpikes(chatOf(2, [[1200, 20, 5]]))).toEqual([]);
  });

  it('ignores a quiet chat’s bursts of under a message a second', () => {
    expect(chatSpikes(chatOf(0, [[600, 10, 0.8]]))).toEqual([]);
    expect(chatSpikes(chatOf(0, [[600, 10, 2]]))).toEqual([{ atS: 600, ratio: 20 }]);
  });

  it('keeps two bursts apart when a window between them is normal', () => {
    const spikes = chatSpikes(
      chatOf(1, [
        [300, 10, 5],
        [320, 10, 9],
      ]),
    );
    expect(spikes).toEqual([
      { atS: 300, ratio: 5 },
      { atS: 320, ratio: 9 },
    ]);
  });

  it('finds nothing without chat', () => {
    expect(chatSpikes({ rate: [] })).toEqual([]);
  });
});
