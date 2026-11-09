import { describe, expect, it } from 'vitest';
import { isFocus } from './focus.ts';

const GTA = '1546803045';
const focus = { titleWords: ['gta 6', 'gta vi'], gameId: GTA };
const clips = (gta: number, other: number) => [
  ...Array.from({ length: gta }, () => ({ offsetS: 0, durationS: 30, views: 9, gameId: GTA })),
  ...Array.from({ length: other }, () => ({ offsetS: 0, durationS: 30, views: 9, gameId: '1' })),
];

describe('isFocus', () => {
  it('takes a title with one of the words, whatever its case', () => {
    expect(isFocus('FIRST DAY IN GTA VI!!', [], focus)).toBe(true);
  });

  it('matches whole words only, so Vice City is not GTA VI', () => {
    expect(isFocus('gta vice city speedrun', [], focus)).toBe(false);
  });

  it('takes a VOD when at least 30% of its clips are of the game', () => {
    expect(isFocus('Just chatting', clips(3, 7), focus)).toBe(true);
    expect(isFocus('Just chatting', clips(2, 8), focus)).toBe(false);
  });

  it('is off with no words and no game', () => {
    expect(isFocus('gta 6', clips(5, 0), { titleWords: [], gameId: null })).toBe(false);
  });
});
