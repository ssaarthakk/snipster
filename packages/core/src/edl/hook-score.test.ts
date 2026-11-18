import { describe, expect, it } from 'vitest';
import { bestHook, scoreHook } from './hook-score.ts';

describe('scoreHook', () => {
  it('does reward a short hook with a number and a question', () => {
    // 50 + 12 (4 words) + 5 (≤ 30 chars) + 10 (digit) + 6 (?)
    expect(scoreHook('He robbed 3 banks?')).toBe(83);
  });

  it('does add 4 per power word, at most 12, and 5 for you or bro', () => {
    // 50 + 12 + 5 + 12 (4 power words, capped) + 5 (bro)
    expect(scoreHook('bro insane crazy wild secret')).toBe(84);
  });

  it('does punish a long hook', () => {
    // 50 − 15 (10 words) − 10 (> 40 chars)
    expect(scoreHook('This is the story of a man and his very long car')).toBe(25);
  });

  it('does punish spoilers, stock phrasing and AI phrases', () => {
    // 50 + 12 + 5 − 10 (spoiler)
    expect(scoreHook('He finally got caught')).toBe(57);
    // 50 + 12 + 5 − 12 (generic)
    expect(scoreHook('Wait for it, police')).toBe(55);
    // 50 + 12 + 5 − 30 (2 AI phrases)
    expect(scoreHook('Buckle up, a next-level chase')).toBe(37);
  });

  it('does stay within 0 to 100', () => {
    expect(scoreHook('unleash delve buckle up dive into chaos ensues')).toBe(0);
  });
});

describe('bestHook', () => {
  it('does pick the highest score, the first on a tie, and none without options', () => {
    expect(bestHook(['Watch this funny moment', 'He robbed 3 banks?'])).toBe('He robbed 3 banks?');
    expect(bestHook(['Cop meets mime', 'Mime meets cop'])).toBe('Cop meets mime');
    expect(bestHook([])).toBeNull();
  });
});
