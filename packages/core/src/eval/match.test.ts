import { describe, expect, it } from 'vitest';
import { transcriptOf } from '../test-transcript.ts';
import { matchClip } from './match.ts';

// One sentence per 10 s, 12 words each: sentence i covers seconds 10i..10i+10.
const sentences = [
  'so the first thing I tell every founder is that nobody cares about your idea',
  'what they care about is whether you can actually ship something people want',
  'we spent two years building the wrong product and burned all of our money',
  'then one night my cofounder called me and said we have to start over',
  'it was the hardest conversation of my life but it saved the whole company',
  'anyway let us talk about hiring because that is where most teams go wrong',
  'the best engineer we ever hired came from a cold email she sent at midnight',
  'she had no degree and no references but her side project blew us away',
];
const episode = transcriptOf(sentences.map((text, i) => [i * 10, i * 10 + 10, 'S0', text])).words;
const words = (...indices: number[]) => indices.flatMap((i) => (sentences[i] ?? '').split(' '));

describe('matchClip', () => {
  it('finds a contiguous clip', () => {
    expect(matchClip(words(2, 3, 4), episode)).toEqual({
      coverage: 1,
      spans: [{ start: 20, end: 50 }],
    });
  });

  it('gives one span per part when the editor cut out the middle', () => {
    expect(matchClip(words(2, 4), episode)?.spans).toEqual([
      { start: 20, end: 30 },
      { start: 40, end: 50 },
    ]);
  });

  it('finds a teaser placed before the body', () => {
    expect(matchClip(words(4, 2, 3), episode)?.spans).toEqual([{ start: 20, end: 50 }]);
  });

  it('ignores case, punctuation and a few misheard words', () => {
    const heard = words(6, 7).map((w, i) => (i === 5 ? 'hard' : `${w.toUpperCase()},`));
    expect(matchClip(heard, episode)?.spans).toEqual([{ start: 60, end: 80 }]);
  });

  it('takes the body, not the cold open, when the episode repeats the Short', () => {
    const withColdOpen = transcriptOf(
      [sentences[4] ?? '', ...sentences].map((text, i) => [i * 10, i * 10 + 10, 'S0', text]),
    ).words;
    expect(matchClip(words(4), withColdOpen)?.spans).toEqual([{ start: 50, end: 60 }]);
  });

  it('rejects a clip from another video', () => {
    const other = 'today we are testing whether a car can survive falling from a crane'.split(' ');
    expect(matchClip(other, episode)).toBeNull();
  });
});
